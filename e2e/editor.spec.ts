import { expect, test } from '@playwright/test'

test('editor can prepare a Telegram rich message', async ({ page }) => {
  let sentBody: Record<string, unknown> | undefined

  await page.route('**/api/telegram/send-rich-message', async (route) => {
    sentBody = route.request().postDataJSON() as Record<string, unknown>
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, result: { message_id: 1 } })
    })
  })

  await page.goto('/', { waitUntil: 'networkidle' })
  await expect(page.getByTestId('connection-status')).toHaveText('Not connected')
  await expect(page.getByLabel('Bot token')).toBeHidden()
  await page.getByTestId('connection-toggle').click()
  await page.getByLabel('Bot token').fill('123456:abcdefghijklmnopqrstuvwxyz')
  await page.getByLabel('Channel or chat').fill('@channel')
  await expect(page.getByTestId('connection-status')).toHaveText('Connected')

  await page.getByTestId('add-button-row').click()
  await expect(page.getByTestId('inline-button-editor')).toBeVisible()
  await expect(page.getByTestId('inline-button-label-0-0')).toHaveValue('Button')
  await expect(page.getByTestId('inline-button-url-0-0')).toHaveValue('https://t.me')
  await page.getByTestId('inline-button-label-0-0').fill('Docs')
  await page.getByTestId('inline-button-url-0-0').fill('https://core.telegram.org/bots/api')
  await expect(page.getByTestId('inline-button-style-default-0-0')).toHaveText('Plain')
  await expect(page.getByTestId('inline-button-style-danger-0-0')).toHaveText('Danger')
  await expect(page.getByTestId('inline-button-style-success-0-0')).toHaveText('Success')
  await page.getByTestId('inline-button-style-primary-0-0').click()
  await page.getByTestId('add-button-to-row-0').click()
  await page.getByTestId('inline-button-label-0-1').fill('Channel')
  await page.getByTestId('inline-button-url-0-1').fill('tg://resolve?domain=telegram')
  await page.getByTestId('add-button-row').click()
  await page.getByTestId('inline-button-label-1-0').fill('Website')
  await page.getByTestId('inline-button-url-1-0').fill('https://telegram.org')
  await page.getByTestId('inline-keyboard-button-0-0').click()
  await expect(page.getByTestId('inline-button-label-0-0')).toHaveValue('Docs')
  await expect(page.getByTestId('message-preview').getByTestId('inline-keyboard-preview')).toContainText('Docs')
  await expect(page.getByTestId('message-preview').getByTestId('inline-keyboard-preview')).toContainText('Website')

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Table' }).click()

  await expect(page.locator('.ProseMirror table')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toBeVisible()
  await expect(page.getByTestId('source-html')).toHaveValue(/<table/)
  await page.getByTestId('source-html').fill('<h1>Post</h1><p>Hello <strong>Telegram</strong></p>')
  await page.getByTestId('preview-tab').click()

  await expect(page.locator('.telegram-preview h1')).toHaveText('Post')
  await expect(page.getByText('Ready')).toBeVisible()

  await page.getByRole('button', { name: 'Send' }).click()
  await expect(page.getByText('Rich message sent', { exact: true }).last()).toBeVisible()
  expect(sentBody?.buttons).toEqual([
    [
      { label: 'Docs', url: 'https://core.telegram.org/bots/api', icon_custom_emoji_id: '', style: 'primary' },
      { label: 'Channel', url: 'tg://resolve?domain=telegram', icon_custom_emoji_id: '', style: '' }
    ],
    [
      { label: 'Website', url: 'https://telegram.org', icon_custom_emoji_id: '', style: '' }
    ]
  ])
})

test('connection credentials are saved only when remembering is enabled', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.getByTestId('connection-toggle').click()
  await page.getByLabel('Bot token').fill('123456:saved-token')
  await page.getByLabel('Channel or chat').fill('@saved-channel')

  await expect.poll(() => page.evaluate(() => localStorage.getItem('telegram-rich-text-editor:connection'))).toBeNull()
  await page.getByLabel('Remember token and channel on this device').check()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('telegram-rich-text-editor:connection'))).toContain('saved-token')

  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.getByTestId('connection-status')).toHaveText('Connected')
  await expect(page.getByLabel('Bot token')).toBeHidden()
  await page.getByTestId('connection-toggle').click()
  await expect(page.getByLabel('Bot token')).toHaveValue('123456:saved-token')
  await expect(page.getByLabel('Channel or chat')).toHaveValue('@saved-channel')

  await page.getByLabel('Remember token and channel on this device').uncheck()
  await expect.poll(() => page.evaluate(() => localStorage.getItem('telegram-rich-text-editor:connection'))).toBeNull()
})

test('connection status and controls fit a mobile editor viewport', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 })
  await page.goto('/', { waitUntil: 'networkidle' })

  const toggle = page.getByTestId('connection-toggle')
  await expect(toggle).toBeVisible()
  await expect(page.getByTestId('connection-status')).toHaveText('Not connected')

  const toggleBox = await toggle.boundingBox()
  expect(toggleBox).not.toBeNull()
  expect((toggleBox?.x || 0) + (toggleBox?.width || 0)).toBeLessThanOrEqual(390)

  await toggle.click()
  await expect(page.getByLabel('Bot token')).toBeVisible()
  await expect(page.getByLabel('Channel or chat')).toBeVisible()
  await expect(page.getByLabel('Remember token and channel on this device')).toBeVisible()
})

test('editor restores an automatic local draft after reload', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })

  await page.getByTestId('source-tab').click()
  await page.getByTestId('source-html').fill('<h1>Autosaved draft</h1><p>Reload me later.</p>')
  await page.getByTestId('preview-tab').click()
  await page.getByTestId('add-button-row').click()
  await page.getByTestId('inline-button-label-0-0').fill('Saved button')
  await page.getByTestId('inline-button-url-0-0').fill('https://t.me/saved')
  await page.reload({ waitUntil: 'networkidle' })

  await expect(page.locator('.telegram-preview h1')).toHaveText('Autosaved draft')
  await expect(page.locator('.telegram-preview p')).toHaveText('Reload me later.')
  await expect(page.getByTestId('inline-keyboard-preview')).toContainText('Saved button')
  await page.getByTestId('inline-keyboard-button-0-0').click()
  await expect(page.getByTestId('inline-button-url-0-0')).toHaveValue('https://t.me/saved')
})

test('theme toggle switches and persists dark mode', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })
  await page.evaluate(() => {
    localStorage.setItem('nuxt-color-mode', 'light')
  })
  await page.reload({ waitUntil: 'networkidle' })

  await expect(page.locator('html')).toHaveClass(/light/)
  await page.getByTestId('theme-toggle').click()

  await expect(page.locator('html')).toHaveClass(/dark/)
  await expect.poll(() => page.evaluate(() => localStorage.getItem('nuxt-color-mode'))).toBe('dark')

  await page.reload({ waitUntil: 'networkidle' })
  await expect(page.locator('html')).toHaveClass(/dark/)
})

test('footer and horizontal rule blocks can be inserted and exported', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Footer' }).click()

  await expect(page.locator('.ProseMirror footer')).toContainText('Footer text')

  await page.locator('.ProseMirror footer').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Horizontal rule' }).click()

  await expect(page.locator('.ProseMirror hr')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<footer><p>Footer text<\/p><\/footer>/)
  await expect(page.getByTestId('source-html')).toHaveValue(/<hr\s*\/?>/)
})

test('image block opens an upload target from the add menu', async ({ page }) => {
  await page.route('**/api/uploads/image', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ url: 'https://example.com/uploads/editor-image.png' })
    })
  })

  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Image' }).click()

  const uploadBlock = page.locator('.ProseMirror .image-upload-block')
  await expect(uploadBlock).toBeVisible()
  await expect(uploadBlock).toContainText('Upload an image')
  await expect(uploadBlock.locator('.image-upload-icon')).toBeVisible()
  await expect(uploadBlock.locator('.image-upload-icon .i-lucide-image')).toBeVisible()
  await expect(uploadBlock.locator('.image-upload-message')).toContainText('PNG, JPG, WebP or GIF (max. 8MB)')

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).not.toHaveValue(/Upload an image/)
  await page.getByTestId('preview-tab').click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await uploadBlock.click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles({
    name: 'editor-image.png',
    mimeType: 'image/png',
    buffer: Buffer.from('fake image')
  })

  const imageFigure = page.locator('.ProseMirror figure.telegram-image-node')
  await expect(imageFigure.locator('img[src="https://example.com/uploads/editor-image.png"]')).toBeVisible()
  await expect(imageFigure.getByLabel('Image caption')).toHaveAttribute('placeholder', 'Add caption')
  await expect(imageFigure.getByLabel('Image credit')).toHaveAttribute('placeholder', 'Add credit')

  await imageFigure.locator('.telegram-image-media').hover()
  await imageFigure.getByRole('button', { name: 'Toggle image spoiler' }).click()
  await imageFigure.getByLabel('Image caption').click()
  await page.keyboard.type('Photo caption')
  await expect(imageFigure.locator('img[src="https://example.com/uploads/editor-image.png"]')).toBeVisible()
  await imageFigure.getByLabel('Image credit').click()
  await page.keyboard.type('Photo credit')
  await expect(imageFigure.locator('img[src="https://example.com/uploads/editor-image.png"]')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<figure><img src="https:\/\/example\.com\/uploads\/editor-image\.png" tg-spoiler ?\/?><figcaption>Photo caption<cite>Photo credit<\/cite><\/figcaption><\/figure>/)
})

test('map block renders with OpenFreeMap in the editor and preview', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Map' }).click()

  const editorMap = page.locator('.ProseMirror tg-map')
  await expect(editorMap).toBeVisible()
  await expect(editorMap).toHaveAttribute('lat', '59.3293')
  await expect(editorMap.locator('canvas')).toBeVisible()

  await editorMap.click({ position: { x: 20, y: 20 } })
  await page.getByTestId('map-settings-button').click()
  await page.getByTestId('map-latitude-input').fill('40.7128')
  await page.getByTestId('map-longitude-input').fill('-74.006')
  await page.getByTestId('map-zoom-input').fill('10.5')
  await page.getByTestId('apply-map-settings').click()

  await expect(editorMap).toHaveAttribute('lat', '40.7128')
  await expect(editorMap).toHaveAttribute('long', '-74.006')
  await expect(editorMap).toHaveAttribute('zoom', '10.5')

  await page.setViewportSize({ width: 390, height: 844 })
  await expect(editorMap).toHaveCSS('max-width', '100%')

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<tg-map lat="40.7128" long="-74.006" zoom="10.5"><\/tg-map>/)

  await page.getByTestId('preview-tab').click()
  const previewMap = page.getByTestId('message-preview').locator('tg-map')
  await expect(previewMap).toBeVisible()
  await expect(previewMap.locator('canvas')).toBeVisible()
})

test('gif uploads are inserted as Telegram video animations', async ({ page }) => {
  await page.route('**/api/uploads/image', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ url: 'https://example.com/uploads/animation.gif' })
    })
  })

  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Image' }).click()

  const fileChooserPromise = page.waitForEvent('filechooser')
  await page.locator('.ProseMirror .image-upload-block').click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles({
    name: 'animation.gif',
    mimeType: 'image/gif',
    buffer: Buffer.from('fake gif')
  })

  await expect(page.locator('.ProseMirror figure.telegram-image-node video[src="https://example.com/uploads/animation.gif"]')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<video src="https:\/\/example\.com\/uploads\/animation\.gif"><\/video>/)
})

test('video block uploads and inserts a Telegram video', async ({ page }) => {
  await page.route('**/api/uploads/video', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ url: 'https://example.com/uploads/editor-video.mp4' })
    })
  })

  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Video' }).click()

  const uploadBlock = page.locator('.ProseMirror .video-upload-block')
  await expect(uploadBlock).toBeVisible()
  await expect(uploadBlock).toContainText('Upload a video')
  await expect(uploadBlock).toContainText('MP4, WebM or MOV (max. 8MB)')

  const fileChooserPromise = page.waitForEvent('filechooser')
  await uploadBlock.click()
  const fileChooser = await fileChooserPromise
  await fileChooser.setFiles({
    name: 'editor-video.mp4',
    mimeType: 'video/mp4',
    buffer: Buffer.from('fake video')
  })

  const videoFigure = page.locator('.ProseMirror figure.telegram-image-node')
  await expect(videoFigure.locator('video[src="https://example.com/uploads/editor-video.mp4"]')).toBeVisible()
  await expect(videoFigure.getByLabel('Video caption')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<video src="https:\/\/example\.com\/uploads\/editor-video\.mp4"><\/video>/)
})

test('details body can contain and highlight rich blocks', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-action-button').click()
  await page.getByRole('menuitem', { name: 'Move into details' }).click()

  const details = page.locator('.ProseMirror div[data-type="details"]')
  const detailsBody = page.locator('.ProseMirror div[data-type="detailsContent"]')
  await expect(detailsBody.locator('h1')).toHaveText('Telegram Rich Text Draft')
  await expect(details.getByRole('button', { name: /Preview state: OPEN/ })).toBeVisible()

  await detailsBody.locator('h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Quote' }).click()

  await expect(detailsBody.locator('blockquote')).toContainText('Quoted text')

  await page.locator('.ProseMirror div[data-type="details"]').hover()
  await expect(detailsBody).toHaveCSS('box-shadow', /inset/)

  await details.getByRole('button', { name: /Preview state: OPEN/ }).click()
  await expect(details.getByRole('button', { name: /Preview state: CLOSED/ })).toBeVisible()
  await expect(detailsBody.locator('h1')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<details><summary>Title<\/summary><h1>Telegram Rich Text Draft<\/h1><blockquote>/)
  await expect(page.getByTestId('source-html')).not.toHaveValue(/<details open>/)

  await page.getByTestId('preview-tab').click()
  const previewDetails = page.locator('.telegram-preview details')
  await expect(previewDetails.locator('summary')).toHaveText('Title')
  await expect(previewDetails.locator('h1')).toBeHidden()
})

test('code and list settings are edited directly on their blocks', async ({ page }) => {
  await page.goto('/', { waitUntil: 'networkidle' })

  await expect(page.getByText('Insert settings', { exact: true })).toHaveCount(0)

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'Code block' }).click()

  const codeBlock = page.locator('.ProseMirror .telegram-code-block')
  const language = codeBlock.getByLabel('Code language')
  await expect(language).toHaveValue('')
  await language.fill('typescript')

  await page.locator('.ProseMirror h1').hover()
  await page.getByTestId('block-add-button').click()
  await page.getByRole('menuitem', { name: 'List', exact: true }).click()

  const listBlock = page.locator('.ProseMirror .telegram-list-block').last()
  const numbered = listBlock.getByLabel('Numbered list')
  await expect(numbered).not.toBeChecked()
  await numbered.check()
  await expect(listBlock.locator('ol')).toBeVisible()

  await page.getByTestId('source-tab').click()
  await expect(page.getByTestId('source-html')).toHaveValue(/<pre><code class="language-typescript">Write code here<\/code><\/pre>/)
  await expect(page.getByTestId('source-html')).toHaveValue(/<ol><li><p>List item<\/p><\/li><\/ol>/)

  await page.setViewportSize({ width: 390, height: 844 })
  await page.getByTestId('preview-tab').click()
  await expect(codeBlock.getByLabel('Code language')).toBeVisible()
  await expect(listBlock.getByLabel('Numbered list')).toBeVisible()

  for (const block of [codeBlock, listBlock]) {
    const box = await block.boundingBox()
    expect(box?.x).toBeGreaterThanOrEqual(0)
    expect((box?.x || 0) + (box?.width || 0)).toBeLessThanOrEqual(390)
  }
})

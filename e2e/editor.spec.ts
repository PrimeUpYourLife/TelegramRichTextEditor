import { expect, test } from '@playwright/test'

test('editor can prepare a Telegram rich message', async ({ page }) => {
  await page.route('**/api/telegram/send-rich-message', async (route) => {
    await route.fulfill({
      contentType: 'application/json',
      body: JSON.stringify({ ok: true, result: { message_id: 1 } })
    })
  })

  await page.goto('/', { waitUntil: 'networkidle' })
  await page.getByLabel('Bot token').fill('123456:abcdefghijklmnopqrstuvwxyz')
  await page.getByLabel('Channel or chat').fill('@channel')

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

  await expect(page.locator('.ProseMirror img[src="https://example.com/uploads/editor-image.png"]')).toBeVisible()
})

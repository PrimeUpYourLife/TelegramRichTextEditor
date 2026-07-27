import { describe, expect, it } from 'vitest'
import { normalizeDetailsContent, normalizeGifImages, normalizeQuoteAuthors, normalizeTaskLists, prepareTelegramHtml, removeEditorOnlyBlocks } from '../utils/telegramHtml'

describe('prepareTelegramHtml', () => {
  it('keeps requested Telegram inline and block tags', () => {
    const input = `
      <b>bold</b><i>italic</i><ins>underlined</ins><del>strike</del>
      <code>inline</code><mark>marked</mark><sub>sub</sub><sup>sup</sup>
      <a href="https://t.me/">inline URL</a>
      <h1>Heading 1</h1><h6>Heading 6</h6><p>Paragraph text</p>
      <pre><code class="language-python">print('ok')</code></pre><hr/>
      <footer><p>Footer text</p></footer>
      <ul><li>unordered list item</li></ul>
      <ol start="3" type="a" reversed><li>ordered list item</li></ol>
      <blockquote>Quote<br>More<cite>The Author</cite></blockquote>
      <img src="https://telegram.org/example/photo.jpg"/>
      <details open><summary>Title</summary><p>Content</p></details>
    `

    const result = prepareTelegramHtml(input)

    expect(result.errors).toEqual([])
    expect(result.html).toContain('<strong>bold</strong>')
    expect(result.html).toContain('<em>italic</em>')
    expect(result.html).toContain('<u>underlined</u>')
    expect(result.html).toContain('<s>strike</s>')
    expect(result.html).toContain('<code class="language-python">')
    expect(result.html).toContain('<hr />')
    expect(result.html).toContain('<footer><p>Footer text</p></footer>')
    expect(result.html).toContain('<ol start="3" type="a" reversed>')
    expect(result.html).toContain('<cite>The Author</cite>')
    expect(result.html).toContain('<img src="https://telegram.org/example/photo.jpg" />')
    expect(result.html).toContain('<details open><summary>Title</summary><p>Content</p></details>')
  })

  it('keeps rich block content inside Tiptap details bodies', () => {
    const input = '<details open><summary>Release notes</summary><div data-type="detailsContent"><h2>Highlights</h2><blockquote><p>Nested quote</p><cite>Editor</cite></blockquote><ul><li>First item</li></ul></div></details>'

    expect(normalizeDetailsContent(input)).toBe('<details open><summary>Release notes</summary><h2>Highlights</h2><blockquote><p>Nested quote</p><cite>Editor</cite></blockquote><ul><li>First item</li></ul></details>')

    const result = prepareTelegramHtml(input)

    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.html).toBe('<details open><summary>Release notes</summary><h2>Highlights</h2><blockquote><p>Nested quote</p><cite>Editor</cite></blockquote><ul><li>First item</li></ul></details>')
  })

  it('keeps complex table attributes supported by Telegram rich HTML', () => {
    const input = `<table bordered striped><caption>Table caption</caption>
      <tr><td colspan="2" rowspan="2" align="left">Value</td><td align="center">Value2</td><td align="right">Value3</td></tr>
      <tr><td valign="top">Value4</td><td valign="middle">Value5</td><td valign="bottom">Value6</td></tr>
      <tr><td>Value7</td></tr></table>`

    const result = prepareTelegramHtml(input)

    expect(result.errors).toEqual([])
    expect(result.html).toContain('<table bordered striped>')
    expect(result.html).toContain('<caption>Table caption</caption>')
    expect(result.html).toContain('colspan="2"')
    expect(result.html).toContain('rowspan="2"')
    expect(result.html).toContain('align="center"')
    expect(result.html).toContain('valign="bottom"')
  })

  it('keeps Telegram map coordinates and strips app-controlled dimensions', () => {
    const result = prepareTelegramHtml('<tg-map lat="59.3293" long="18.0686" zoom="12" width="650" height="360"></tg-map>')

    expect(result.errors).toEqual([])
    expect(result.html).toBe('<tg-map lat="59.3293" long="18.0686" zoom="12"></tg-map>')
  })

  it('keeps image figures with optional captions, credits, and spoilers', () => {
    const cases = [
      {
        input: '<figure><img src="https://telegram.org/example/photo.jpg" tg-spoiler></figure>',
        expected: '<figure><img src="https://telegram.org/example/photo.jpg" tg-spoiler /></figure>'
      },
      {
        input: '<figure><img src="https://telegram.org/example/photo.jpg"><figcaption>Photo caption</figcaption></figure>',
        expected: '<figure><img src="https://telegram.org/example/photo.jpg" /><figcaption>Photo caption</figcaption></figure>'
      },
      {
        input: '<figure><img src="https://telegram.org/example/photo.jpg"><figcaption><cite>Photo credit</cite></figcaption></figure>',
        expected: '<figure><img src="https://telegram.org/example/photo.jpg" /><figcaption><cite>Photo credit</cite></figcaption></figure>'
      },
      {
        input: '<figure><img src="https://telegram.org/example/photo.jpg"><figcaption>Photo caption<cite>Photo credit</cite></figcaption></figure>',
        expected: '<figure><img src="https://telegram.org/example/photo.jpg" /><figcaption>Photo caption<cite>Photo credit</cite></figcaption></figure>'
      }
    ]

    for (const testCase of cases) {
      const result = prepareTelegramHtml(testCase.input)

      expect(result.errors).toEqual([])
      expect(result.html).toBe(testCase.expected)
    }
  })

  it('normalizes GIF images to Telegram video animations', () => {
    const input = '<img src="https://telegram.org/example/animation.gif?cache=1" alt="Animation" tg-spoiler>'

    expect(normalizeGifImages(input)).toBe('<video src="https://telegram.org/example/animation.gif?cache=1" tg-spoiler></video>')

    const result = prepareTelegramHtml(input)

    expect(result.errors).toEqual([])
    expect(result.html).toBe('<video src="https://telegram.org/example/animation.gif?cache=1" tg-spoiler></video>')
  })

  it('normalizes Tiptap task lists to Telegram checkbox HTML', () => {
    const input = `<ul data-type="taskList"><li data-type="taskItem" data-checked="true"><label><input type="checkbox" checked="checked"><span></span></label><div><p>Checked checkbox</p></div></li><li data-type="taskItem" data-checked="false"><label><input type="checkbox"><span></span></label><div><p>Unchecked checkbox</p></div></li></ul>`

    expect(normalizeTaskLists(input)).toContain('<input type="checkbox" checked>Checked checkbox')

    const result = prepareTelegramHtml(input)
    expect(result.html).toContain('<li><input type="checkbox" checked />Checked checkbox</li>')
    expect(result.html).toContain('<li><input type="checkbox" />Unchecked checkbox</li>')
  })

  it('normalizes selected blockquote author rows to Telegram cite tags', () => {
    const input = '<blockquote><p>Quote line</p><p data-telegram-author="true">Author Name</p></blockquote>'

    expect(normalizeQuoteAuthors(input)).toContain('<cite>Author Name</cite>')

    const result = prepareTelegramHtml(input)
    expect(result.errors).toEqual([])
    expect(result.html).toBe('<blockquote><p>Quote line</p><cite>Author Name</cite></blockquote>')
  })

  it('removes pending editor image upload blocks from output', () => {
    const input = '<h1>Post</h1><div data-image-upload-id="image-upload-1" class="image-upload-block"><span class="image-upload-icon"></span><p>Upload an image</p><span class="image-upload-message">PNG, JPG, WebP or GIF (max. 8MB)</span></div><p>Body</p>'

    expect(removeEditorOnlyBlocks(input)).toBe('<h1>Post</h1><p>Body</p>')

    const result = prepareTelegramHtml(input)
    expect(result.errors).toEqual([])
    expect(result.warnings).toEqual([])
    expect(result.html).toBe('<h1>Post</h1><p>Body</p>')
  })

  it('treats a pending editor image upload block by itself as empty output', () => {
    const result = prepareTelegramHtml('<div data-image-upload-id="image-upload-1"><p>Upload an image</p></div>')

    expect(result.html).toBe('')
    expect(result.errors).toEqual(['The rich message is empty after Telegram HTML cleanup.'])
  })

  it('keeps only the final marked blockquote row as the author', () => {
    const input = '<blockquote><p data-telegram-author="true">Quote line</p><p data-telegram-author="true">Author Name</p></blockquote>'

    const result = prepareTelegramHtml(input)

    expect(result.errors).toEqual([])
    expect(result.html).toBe('<blockquote><p>Quote line</p><cite>Author Name</cite></blockquote>')
  })

  it('blocks non-public media urls before send', () => {
    expect(prepareTelegramHtml('<img src="data:image/png;base64,abc">').errors[0]).toContain('HTTP or HTTPS')
    expect(prepareTelegramHtml('<img src="http://localhost:3000/uploads/a.png">').errors[0]).toContain('localhost')
  })
})

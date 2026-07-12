import sanitizeHtml from 'sanitize-html'
import { HTMLElement, parse } from 'node-html-parser'

export interface TelegramHtmlResult {
  html: string
  warnings: string[]
  errors: string[]
}

const supportedTags = [
  'a',
  'b',
  'strong',
  'i',
  'em',
  'u',
  'ins',
  's',
  'strike',
  'del',
  'code',
  'mark',
  'sub',
  'sup',
  'tg-spoiler',
  'tg-reference',
  'tg-emoji',
  'tg-time',
  'tg-math',
  'tg-math-block',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'p',
  'br',
  'pre',
  'footer',
  'hr',
  'ul',
  'ol',
  'li',
  'input',
  'blockquote',
  'cite',
  'aside',
  'img',
  'video',
  'audio',
  'figure',
  'figcaption',
  'tg-map',
  'tg-collage',
  'tg-slideshow',
  'table',
  'caption',
  'tr',
  'th',
  'td',
  'details',
  'summary'
]

const transformTags: sanitizeHtml.IOptions['transformTags'] = {
  b: 'strong',
  i: 'em',
  ins: 'u',
  strike: 's',
  del: 's'
}

const allowedAttributes: sanitizeHtml.IOptions['allowedAttributes'] = {
  a: ['href', 'name'],
  code: ['class'],
  'tg-reference': ['name'],
  'tg-emoji': ['emoji-id'],
  'tg-time': ['unix', 'format'],
  ol: ['start', 'type', 'reversed'],
  li: ['value', 'type'],
  input: ['type', 'checked'],
  img: ['src', 'alt', 'tg-spoiler'],
  video: ['src', 'tg-spoiler'],
  audio: ['src'],
  'tg-map': ['lat', 'long', 'zoom', 'width', 'height'],
  table: ['bordered', 'striped'],
  td: ['colspan', 'rowspan', 'align', 'valign'],
  th: ['colspan', 'rowspan', 'align', 'valign'],
  details: ['open']
}

export function prepareTelegramHtml(input: string, publicMediaRequired = true): TelegramHtmlResult {
  const warnings: string[] = []
  const errors: string[] = []
  const normalized = normalizeGifImages(normalizeQuoteAuthors(normalizeTaskLists(normalizeDetailsContent(removeEditorOnlyBlocks(input)))))

  const html = sanitizeHtml(normalized, {
    allowedTags: supportedTags,
    allowedAttributes,
    allowedSchemes: ['http', 'https', 'mailto', 'tel', 'tg'],
    allowedSchemesAppliedToAttributes: ['href', 'src'],
    allowProtocolRelative: false,
    allowedClasses: {
      code: [/^language-[\w-]+$/]
    },
    transformTags,
    nonBooleanAttributes: [
      'href',
      'src',
      'alt',
      'name',
      'class',
      'start',
      'type',
      'value',
      'colspan',
      'rowspan',
      'align',
      'valign',
      'lat',
      'long',
      'zoom',
      'width',
      'height',
      'format',
      'unix',
      'emoji-id'
    ]
  }).trim()

  if (!html) {
    errors.push('The rich message is empty after Telegram HTML cleanup.')
  }

  if (html.length > 32768) {
    errors.push('Telegram rich messages can contain at most 32768 UTF-8 characters.')
  }

  for (const issue of findMediaUrlIssues(input, publicMediaRequired)) {
    errors.push(issue)
  }

  const blockCount = countRichBlocks(html)
  if (blockCount > 500) {
    errors.push('Telegram rich messages can contain at most 500 blocks.')
  } else if (blockCount > 450) {
    warnings.push('This message is close to Telegram\'s 500-block rich message limit.')
  }

  if (html !== normalized.trim()) {
    warnings.push('Unsupported attributes or tags were removed for Telegram compatibility.')
  }

  return { html, warnings: [...new Set(warnings)], errors: [...new Set(errors)] }
}

export function normalizeTaskLists(input: string) {
  const root = parse(input, {
    blockTextElements: {
      script: false,
      noscript: false,
      style: false,
      pre: true
    }
  })

  for (const list of root.querySelectorAll('ul[data-type="taskList"]')) {
    list.removeAttribute('data-type')

    for (const item of list.querySelectorAll('li[data-type="taskItem"]')) {
      const checked = item.getAttribute('data-checked') === 'true' || item.querySelector('input[checked]') !== null
      const contentSource = item.querySelector('div') || item
      const content = unwrapSingleParagraph(contentSource.innerHTML)

      item.removeAttribute('data-type')
      item.removeAttribute('data-checked')
      item.set_content(`<input type="checkbox"${checked ? ' checked' : ''}>${content}`)
    }
  }

  return root.toString()
}

export function removeEditorOnlyBlocks(input: string) {
  const root = parse(input, {
    blockTextElements: {
      script: false,
      noscript: false,
      style: false,
      pre: true
    }
  })

  for (const block of root.querySelectorAll('[data-image-upload-id], [data-video-upload-id]')) {
    block.remove()
  }

  return root.toString()
}

export function normalizeGifImages(input: string) {
  const root = parse(input, {
    blockTextElements: {
      script: false,
      noscript: false,
      style: false,
      pre: true
    }
  })

  for (const image of root.querySelectorAll('img[src]')) {
    const src = image.getAttribute('src') || ''
    if (!isGifMediaSrc(src)) continue

    const attrs = [`src="${escapeHtmlAttribute(src)}"`]
    if (image.hasAttribute('tg-spoiler')) {
      attrs.push('tg-spoiler')
    }

    image.replaceWith(`<video ${attrs.join(' ')}></video>`)
  }

  return root.toString()
}

export function normalizeQuoteAuthors(input: string) {
  const root = parse(input, {
    blockTextElements: {
      script: false,
      noscript: false,
      style: false,
      pre: true
    }
  })

  for (const quote of root.querySelectorAll('blockquote')) {
    const directAuthorRows = quote.childNodes.filter((child): child is HTMLElement => {
      return child instanceof HTMLElement
        && child.tagName === 'P'
        && child.getAttribute('data-telegram-author') === 'true'
    })
    const author = directAuthorRows.at(-1)

    for (const row of directAuthorRows) {
      row.removeAttribute('data-telegram-author')
    }

    if (author) {
      author.replaceWith(`<cite>${author.innerHTML}</cite>`)
    }
  }

  return root.toString()
}

export function normalizeDetailsContent(input: string) {
  const root = parse(input, {
    blockTextElements: {
      script: false,
      noscript: false,
      style: false,
      pre: true
    }
  })

  for (const content of root.querySelectorAll('details > div[data-type="detailsContent"]')) {
    content.replaceWith(content.innerHTML)
  }

  return root.toString()
}

export function countRichBlocks(html: string) {
  const matches = html.match(/<(h[1-6]|p|pre|footer|hr|ul|ol|li|blockquote|aside|img|video|audio|figure|tg-map|tg-collage|tg-slideshow|table|tr|details)\b/gi)
  return matches?.length || 0
}

function unwrapSingleParagraph(value: string) {
  return value.trim().replace(/^<p>([\s\S]*)<\/p>$/i, '$1')
}

function isGifMediaSrc(value: string) {
  try {
    const url = new URL(value, 'https://example.invalid')
    return url.pathname.toLowerCase().endsWith('.gif')
  } catch {
    return /\.gif(?:$|[?#])/i.test(value)
  }
}

function escapeHtmlAttribute(value: string) {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
}

function findMediaUrlIssues(html: string, publicMediaRequired: boolean) {
  const issues: string[] = []
  const mediaSrcPattern = /<(img|video|audio)\b[^>]*\bsrc=(["'])(.*?)\2/gi
  let match: RegExpExecArray | null

  while ((match = mediaSrcPattern.exec(html)) !== null) {
    const src = match[3] || ''

    if (/^(data|blob|file):/i.test(src)) {
      issues.push('Media blocks must use HTTP or HTTPS URLs before they can be sent to Telegram.')
      continue
    }

    if (!/^https?:\/\//i.test(src) && !/^tg:\/\//i.test(src)) {
      issues.push('Media blocks must use absolute HTTP or HTTPS URLs before they can be sent to Telegram.')
      continue
    }

    if (publicMediaRequired && /^https?:\/\//i.test(src) && isLocalMediaUrl(src)) {
      issues.push('Media URLs that point to localhost cannot be sent to Telegram; configure NUXT_PUBLIC_SITE_URL with a public HTTPS URL.')
    }
  }

  return issues
}

function isLocalMediaUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol !== 'https:' || ['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)
  } catch {
    return true
  }
}

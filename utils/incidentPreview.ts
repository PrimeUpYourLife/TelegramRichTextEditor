import { prepareTelegramHtml, type TelegramHtmlResult } from './telegramHtml'

/** Convert the Context Platform v1 plain-text delivery preview into editor-safe HTML. */
export function prepareIncidentPreview(input: unknown): TelegramHtmlResult {
  if (!input || typeof input !== 'object' || !('ok' in input) || input.ok !== true || !('data' in input)) {
    throw new Error('Expected a successful Context Platform delivery preview')
  }
  const preview = input.data
  if (!preview || typeof preview !== 'object' || !('channel' in preview) || preview.channel !== 'telegram'
    || !('sent' in preview) || preview.sent !== false || !('parseMode' in preview) || preview.parseMode !== 'plain'
    || !('content' in preview) || typeof preview.content !== 'string' || !preview.content.trim() || preview.content.length > 4096) {
    throw new Error('Expected an unsent Telegram plain-text preview of at most 4096 characters')
  }
  const escaped = preview.content.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;').replace(/\r?\n/g, '<br>')
  return prepareTelegramHtml(`<p>${escaped}</p>`)
}

import { prepareTelegramHtml } from './telegramHtml'

export interface SendRichMessageBody {
  botToken?: string
  chatId?: string | number
  html?: string
  options?: {
    disableNotification?: boolean
    protectContent?: boolean
    isRtl?: boolean
    skipEntityDetection?: boolean
  }
}

export function validateBotToken(token: unknown) {
  return typeof token === 'string' && /^\d+:[A-Za-z0-9_-]{20,}$/.test(token)
}

export function buildTelegramPayload(body: SendRichMessageBody) {
  if (!validateBotToken(body.botToken)) {
    throw new Error('Enter a valid Telegram bot token.')
  }

  if (body.chatId === undefined || body.chatId === null || String(body.chatId).trim() === '') {
    throw new Error('Enter a target channel username or chat id.')
  }

  const result = prepareTelegramHtml(body.html || '', true)
  if (result.errors.length) {
    throw new Error(result.errors[0])
  }

  return {
    endpoint: `https://api.telegram.org/bot${body.botToken}/sendRichMessage`,
    payload: {
      chat_id: body.chatId,
      rich_message: {
        html: result.html,
        ...(body.options?.isRtl ? { is_rtl: true } : {}),
        ...(body.options?.skipEntityDetection ? { skip_entity_detection: true } : {})
      },
      ...(body.options?.disableNotification ? { disable_notification: true } : {}),
      ...(body.options?.protectContent ? { protect_content: true } : {})
    },
    html: result.html
  }
}

export function normalizeTelegramError(error: unknown) {
  if (typeof error === 'object' && error !== null && 'data' in error) {
    const data = (error as { data?: { description?: string, error_code?: number } }).data
    if (data?.description) {
      return {
        message: data.description,
        errorCode: data.error_code
      }
    }
  }

  if (error instanceof Error && error.message) {
    return { message: error.message }
  }

  return { message: 'Telegram rejected the rich message.' }
}

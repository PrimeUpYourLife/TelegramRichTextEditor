import { prepareTelegramHtml } from './telegramHtml'

export const telegramButtonStyles = ['primary', 'success', 'danger'] as const

export type TelegramButtonStyle = typeof telegramButtonStyles[number]

export interface TelegramInlineButtonInput {
  label?: string
  url?: string
  icon_custom_emoji_id?: string
  style?: string
}

export type TelegramInlineButtonRowsInput = TelegramInlineButtonInput[][]

export interface TelegramInlineKeyboardButton {
  text: string
  url: string
  icon_custom_emoji_id?: string
  style?: TelegramButtonStyle
}

export interface TelegramInlineKeyboardMarkup {
  inline_keyboard: TelegramInlineKeyboardButton[][]
}

export interface SendRichMessageBody {
  botToken?: string
  chatId?: string | number
  html?: string
  buttons?: TelegramInlineButtonRowsInput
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

export function buildInlineKeyboardMarkup(rows?: TelegramInlineButtonRowsInput): TelegramInlineKeyboardMarkup | undefined {
  if (!rows?.length) return undefined

  const inlineKeyboard: TelegramInlineKeyboardButton[][] = []

  rows.forEach((row, rowIndex) => {
    if (!Array.isArray(row)) {
      throw new Error('Button rows must be arrays.')
    }

    const buttons = row
      .filter(button => hasButtonDraftValue(button))
      .map((button, buttonIndex): TelegramInlineKeyboardButton => {
        const label = button.label?.trim() || ''
        const url = button.url?.trim() || ''
        const iconCustomEmojiId = button.icon_custom_emoji_id?.trim()
        const style = button.style?.trim()

        if (!label) {
          throw new Error(`Button ${buttonIndex + 1} in row ${rowIndex + 1} needs a label.`)
        }

        if (!url) {
          throw new Error(`Button "${label}" needs a URL.`)
        }

        if (!isValidInlineButtonUrl(url)) {
          throw new Error(`Button "${label}" must use an HTTP, HTTPS, or tg:// URL.`)
        }

        if (style && !isTelegramButtonStyle(style)) {
          throw new Error(`Button "${label}" uses an unsupported style.`)
        }

        const normalizedButton: TelegramInlineKeyboardButton = {
          text: label,
          url
        }

        if (iconCustomEmojiId) {
          normalizedButton.icon_custom_emoji_id = iconCustomEmojiId
        }

        if (style && isTelegramButtonStyle(style)) {
          normalizedButton.style = style
        }

        return normalizedButton
      })

    if (buttons.length > 8) {
      throw new Error(`Button row ${rowIndex + 1} can contain at most 8 buttons.`)
    }

    if (buttons.length) {
      inlineKeyboard.push(buttons)
    }
  })

  return inlineKeyboard.length ? { inline_keyboard: inlineKeyboard } : undefined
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

  const replyMarkup = buildInlineKeyboardMarkup(body.buttons)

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
      ...(body.options?.protectContent ? { protect_content: true } : {}),
      ...(replyMarkup ? { reply_markup: replyMarkup } : {})
    },
    html: result.html
  }
}

function hasButtonDraftValue(button: TelegramInlineButtonInput) {
  return Boolean(
    button?.label?.trim()
    || button?.url?.trim()
    || button?.icon_custom_emoji_id?.trim()
    || button?.style?.trim()
  )
}

function isValidInlineButtonUrl(value: string) {
  return /^(https?:\/\/|tg:\/\/)/i.test(value)
}

function isTelegramButtonStyle(value: string): value is TelegramButtonStyle {
  return telegramButtonStyles.includes(value as TelegramButtonStyle)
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

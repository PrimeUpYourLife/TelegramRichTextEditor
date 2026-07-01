import { describe, expect, it } from 'vitest'
import { buildTelegramPayload, normalizeTelegramError, validateBotToken } from '../utils/telegramApi'

describe('telegram API helpers', () => {
  it('validates bot token shape', () => {
    expect(validateBotToken('123456:abcdefghijklmnopqrstuvwxyz')).toBe(true)
    expect(validateBotToken('bad-token')).toBe(false)
  })

  it('builds a sendRichMessage payload without exposing extra fields', () => {
    const request = buildTelegramPayload({
      botToken: '123456:abcdefghijklmnopqrstuvwxyz',
      chatId: '@channel',
      html: '<p>Hello <strong>Telegram</strong></p>',
      options: {
        disableNotification: true,
        protectContent: true,
        isRtl: true,
        skipEntityDetection: true
      }
    })

    expect(request.endpoint).toBe('https://api.telegram.org/bot123456:abcdefghijklmnopqrstuvwxyz/sendRichMessage')
    expect(request.payload).toEqual({
      chat_id: '@channel',
      rich_message: {
        html: '<p>Hello <strong>Telegram</strong></p>',
        is_rtl: true,
        skip_entity_detection: true
      },
      disable_notification: true,
      protect_content: true
    })
  })

  it('normalizes Telegram errors without requiring token data', () => {
    expect(normalizeTelegramError({ data: { error_code: 400, description: 'Bad Request: chat not found' } })).toEqual({
      errorCode: 400,
      message: 'Bad Request: chat not found'
    })
  })
})

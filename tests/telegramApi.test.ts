import { describe, expect, it } from 'vitest'
import { buildInlineKeyboardMarkup, buildTelegramPayload, normalizeTelegramError, validateBotToken } from '../utils/telegramApi'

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
      buttons: [[
        {
          label: 'Open',
          url: 'https://telegram.org',
          icon_custom_emoji_id: '5368324170671202286',
          style: 'primary'
        }
      ]],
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
      reply_markup: {
        inline_keyboard: [[{
          text: 'Open',
          url: 'https://telegram.org',
          icon_custom_emoji_id: '5368324170671202286',
          style: 'primary'
        }]]
      },
      disable_notification: true,
      protect_content: true
    })
  })

  it('builds inline keyboard rows and ignores empty button drafts', () => {
    expect(buildInlineKeyboardMarkup([
      [
        { label: 'Docs', url: 'https://core.telegram.org/bots/api' },
        { label: 'Channel', url: 'tg://resolve?domain=telegram', style: 'success' },
        { label: '', url: '', style: '' }
      ],
      []
    ])).toEqual({
      inline_keyboard: [[
        { text: 'Docs', url: 'https://core.telegram.org/bots/api' },
        { text: 'Channel', url: 'tg://resolve?domain=telegram', style: 'success' }
      ]]
    })
  })

  it('rejects invalid inline keyboard rows', () => {
    expect(() => buildInlineKeyboardMarkup([[
      { label: 'Too many', url: 'https://example.com' },
      { label: 'Two', url: 'https://example.com' },
      { label: 'Three', url: 'https://example.com' },
      { label: 'Four', url: 'https://example.com' },
      { label: 'Five', url: 'https://example.com' },
      { label: 'Six', url: 'https://example.com' },
      { label: 'Seven', url: 'https://example.com' },
      { label: 'Eight', url: 'https://example.com' },
      { label: 'Nine', url: 'https://example.com' }
    ]])).toThrow('at most 8 buttons')

    expect(() => buildInlineKeyboardMarkup([[{ label: 'Bad URL', url: 'ftp://example.com' }]])).toThrow('HTTP, HTTPS, or tg://')
    expect(() => buildInlineKeyboardMarkup([[{ label: 'Bad style', url: 'https://example.com', style: 'loud' }]])).toThrow('unsupported style')
  })

  it('normalizes Telegram errors without requiring token data', () => {
    expect(normalizeTelegramError({ data: { error_code: 400, description: 'Bad Request: chat not found' } })).toEqual({
      errorCode: 400,
      message: 'Bad Request: chat not found'
    })
  })
})

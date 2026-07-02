import { describe, expect, it } from 'vitest'
import { isPasswordProtectedPath } from '../utils/routeAccess'

describe('password lock route matching', () => {
  it('keeps API routes protected except auth endpoints', () => {
    expect(isPasswordProtectedPath('/api/telegram/send-rich-message')).toBe(true)
    expect(isPasswordProtectedPath('/api/uploads/image')).toBe(true)
    expect(isPasswordProtectedPath('/api/auth/session')).toBe(false)
    expect(isPasswordProtectedPath('/api/auth/login')).toBe(false)
  })

  it('leaves uploaded media public so Telegram can fetch rich message attachments', () => {
    expect(isPasswordProtectedPath('/uploads/photo.png')).toBe(false)
  })
})

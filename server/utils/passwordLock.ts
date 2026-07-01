import { createHmac, timingSafeEqual } from 'node:crypto'
import type { H3Event } from 'h3'
import { getCookie, getRequestURL, setCookie } from 'h3'

const PASSWORD_COOKIE = 'telegram_rich_text_editor_auth'

const getAppPassword = () => {
  const config = useRuntimeConfig()
  return String(config.appPassword || '')
}

const createSessionToken = (password: string) => {
  return createHmac('sha256', password).update('telegram-rich-text-editor').digest('hex')
}

const constantTimeEquals = (actual: string, expected: string) => {
  const actualBuffer = Buffer.from(actual)
  const expectedBuffer = Buffer.from(expected)

  return actualBuffer.length === expectedBuffer.length && timingSafeEqual(actualBuffer, expectedBuffer)
}

export const isPasswordLockEnabled = () => Boolean(getAppPassword())

export const hasValidPasswordSession = (event: H3Event) => {
  const password = getAppPassword()
  if (!password) return true

  const token = getCookie(event, PASSWORD_COOKIE)
  return Boolean(token && constantTimeEquals(token, createSessionToken(password)))
}

export const verifyPassword = (candidate: string) => {
  const password = getAppPassword()
  return Boolean(password && constantTimeEquals(candidate, password))
}

export const setPasswordSession = (event: H3Event) => {
  const password = getAppPassword()
  const requestUrl = getRequestURL(event)

  setCookie(event, PASSWORD_COOKIE, createSessionToken(password), {
    httpOnly: true,
    sameSite: 'lax',
    secure: requestUrl.protocol === 'https:',
    path: '/',
    maxAge: 60 * 60 * 24 * 30
  })
}

import { createError, readBody } from 'h3'
import { setPasswordSession, verifyPassword } from '../../utils/passwordLock'

export default defineEventHandler(async (event) => {
  const body = await readBody<{ password?: unknown }>(event)
  const password = typeof body.password === 'string' ? body.password : ''

  if (!verifyPassword(password)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Invalid password'
    })
  }

  setPasswordSession(event)

  return { authenticated: true }
})

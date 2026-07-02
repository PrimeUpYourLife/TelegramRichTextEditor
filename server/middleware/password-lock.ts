import { createError, getRequestURL } from 'h3'
import { isPasswordProtectedPath } from '~/utils/routeAccess'
import { hasValidPasswordSession, isPasswordLockEnabled } from '../utils/passwordLock'

export default defineEventHandler((event) => {
  if (!isPasswordLockEnabled() || hasValidPasswordSession(event)) return

  const { pathname } = getRequestURL(event)

  if (isPasswordProtectedPath(pathname)) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Password required'
    })
  }
})

import { createError, getRequestURL } from 'h3'
import { hasValidPasswordSession, isPasswordLockEnabled } from '../utils/passwordLock'

export default defineEventHandler((event) => {
  if (!isPasswordLockEnabled() || hasValidPasswordSession(event)) return

  const { pathname } = getRequestURL(event)
  const isAuthRoute = pathname.startsWith('/api/auth/')
  const isProtectedRoute = pathname.startsWith('/api/') || pathname.startsWith('/uploads/')

  if (isProtectedRoute && !isAuthRoute) {
    throw createError({
      statusCode: 401,
      statusMessage: 'Password required'
    })
  }
})

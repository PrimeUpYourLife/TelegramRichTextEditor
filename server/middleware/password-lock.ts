import { createError, getRequestURL } from 'h3'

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

export function isPasswordProtectedPath(pathname: string) {
  const isAuthRoute = pathname.startsWith('/api/auth/')
  return pathname.startsWith('/api/') && !isAuthRoute
}

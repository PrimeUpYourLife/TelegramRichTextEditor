export default defineEventHandler((event) => {
  return {
    locked: isPasswordLockEnabled(),
    authenticated: hasValidPasswordSession(event)
  }
})

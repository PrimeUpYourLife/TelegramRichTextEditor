import { hasValidPasswordSession, isPasswordLockEnabled } from '../../utils/passwordLock'

export default defineEventHandler((event) => {
  return {
    locked: isPasswordLockEnabled(),
    authenticated: hasValidPasswordSession(event)
  }
})

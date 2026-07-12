const allowedImageMimeTypes = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif'
])

const allowedVideoMimeTypes = new Set([
  'video/mp4',
  'video/webm',
  'video/quicktime'
])

const extensionByMimeType: Record<string, string> = {
  'image/jpeg': 'jpg',
  'image/png': 'png',
  'image/webp': 'webp',
  'image/gif': 'gif',
  'video/mp4': 'mp4',
  'video/webm': 'webm',
  'video/quicktime': 'mov'
}

export const maxUploadBytes = 8 * 1024 * 1024

export function isAllowedImageMimeType(mimeType = '') {
  return allowedImageMimeTypes.has(mimeType.toLowerCase())
}

export function isAllowedVideoMimeType(mimeType = '') {
  return allowedVideoMimeTypes.has(mimeType.toLowerCase())
}

export function extensionForMimeType(mimeType: string) {
  return extensionByMimeType[mimeType.toLowerCase()]
}

export function buildPublicUploadUrl(baseUrl: string, fileName: string) {
  const base = baseUrl.replace(/\/$/, '')
  return `${base}/uploads/${encodeURIComponent(fileName)}`
}

export function isPublicHttpsUrl(value: string) {
  try {
    const url = new URL(value)
    return url.protocol === 'https:' && !['localhost', '127.0.0.1', '0.0.0.0'].includes(url.hostname)
  } catch {
    return false
  }
}

import { describe, expect, it } from 'vitest'
import { buildPublicUploadUrl, extensionForMimeType, isAllowedImageMimeType, isAllowedVideoMimeType, isPublicHttpsUrl } from '../utils/uploads'

describe('upload helpers', () => {
  it('accepts supported image MIME types', () => {
    expect(isAllowedImageMimeType('image/png')).toBe(true)
    expect(isAllowedImageMimeType('image/jpeg')).toBe(true)
    expect(isAllowedImageMimeType('image/svg+xml')).toBe(false)
  })

  it('accepts supported video MIME types', () => {
    expect(isAllowedVideoMimeType('video/mp4')).toBe(true)
    expect(isAllowedVideoMimeType('video/webm')).toBe(true)
    expect(isAllowedVideoMimeType('video/quicktime')).toBe(true)
    expect(isAllowedVideoMimeType('video/x-msvideo')).toBe(false)
  })

  it('maps MIME types to safe extensions', () => {
    expect(extensionForMimeType('image/webp')).toBe('webp')
    expect(extensionForMimeType('image/gif')).toBe('gif')
    expect(extensionForMimeType('video/mp4')).toBe('mp4')
    expect(extensionForMimeType('video/quicktime')).toBe('mov')
  })

  it('builds public upload URLs', () => {
    expect(buildPublicUploadUrl('https://example.com/', 'one two.png')).toBe('https://example.com/uploads/one%20two.png')
  })

  it('requires public HTTPS URLs for Telegram media', () => {
    expect(isPublicHttpsUrl('https://example.com')).toBe(true)
    expect(isPublicHttpsUrl('http://example.com')).toBe(false)
    expect(isPublicHttpsUrl('https://localhost:3000')).toBe(false)
  })
})

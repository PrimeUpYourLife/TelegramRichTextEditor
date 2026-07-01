import { readFile, stat } from 'node:fs/promises'
import { basename, join } from 'node:path'
import { createError, getRouterParam, setHeader } from 'h3'
import { useRuntimeConfig } from '#imports'

const mimeTypes: Record<string, string> = {
  gif: 'image/gif',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
  png: 'image/png',
  webp: 'image/webp'
}

export default defineEventHandler(async (event) => {
  const name = basename(getRouterParam(event, 'name') || '')
  if (!name) {
    throw createError({ statusCode: 404, statusMessage: 'Upload not found.' })
  }

  const config = useRuntimeConfig(event)
  const filePath = join(process.cwd(), String(config.uploadDir), name)

  try {
    await stat(filePath)
    const extension = name.split('.').pop()?.toLowerCase() || ''
    setHeader(event, 'Content-Type', mimeTypes[extension] || 'application/octet-stream')
    setHeader(event, 'Cache-Control', 'public, max-age=31536000, immutable')
    return await readFile(filePath)
  } catch {
    throw createError({ statusCode: 404, statusMessage: 'Upload not found.' })
  }
})

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createError, getRequestURL, readMultipartFormData } from 'h3'
import { useRuntimeConfig } from '#imports'
import {
  buildPublicUploadUrl,
  extensionForMimeType,
  isAllowedVideoMimeType,
  maxUploadBytes
} from '~/utils/uploads'

export default defineEventHandler(async (event) => {
  const form = await readMultipartFormData(event)
  const video = form?.find(part => part.name === 'video' && part.data?.length)

  if (!video) {
    throw createError({ statusCode: 400, statusMessage: 'Upload a video file.' })
  }

  const mimeType = video.type || ''
  if (!isAllowedVideoMimeType(mimeType)) {
    throw createError({ statusCode: 415, statusMessage: 'Only MP4, WebM, and MOV videos are supported.' })
  }

  if (video.data.length > maxUploadBytes) {
    throw createError({ statusCode: 413, statusMessage: 'Videos must be 8 MB or smaller.' })
  }

  const config = useRuntimeConfig(event)
  const uploadDir = join(process.cwd(), String(config.uploadDir))
  await mkdir(uploadDir, { recursive: true })

  const extension = extensionForMimeType(mimeType)
  const fileName = `${randomUUID()}.${extension}`
  await writeFile(join(uploadDir, fileName), video.data)

  const baseUrl = String(config.public.siteUrl || getRequestURL(event).origin)
  return { url: buildPublicUploadUrl(baseUrl, fileName) }
})

import { mkdir, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import { randomUUID } from 'node:crypto'
import { createError, getRequestURL, readMultipartFormData } from 'h3'
import { useRuntimeConfig } from '#imports'
import {
  buildPublicUploadUrl,
  extensionForMimeType,
  isAllowedImageMimeType,
  maxUploadBytes
} from '~/utils/uploads'

export default defineEventHandler(async (event) => {
  const form = await readMultipartFormData(event)
  const image = form?.find(part => part.name === 'image' && part.data?.length)

  if (!image) {
    throw createError({ statusCode: 400, statusMessage: 'Upload an image file.' })
  }

  const mimeType = image.type || ''
  if (!isAllowedImageMimeType(mimeType)) {
    throw createError({ statusCode: 415, statusMessage: 'Only JPEG, PNG, WebP, and GIF images are supported.' })
  }

  if (image.data.length > maxUploadBytes) {
    throw createError({ statusCode: 413, statusMessage: 'Images must be 8 MB or smaller.' })
  }

  const config = useRuntimeConfig(event)
  const uploadDir = join(process.cwd(), String(config.uploadDir))
  await mkdir(uploadDir, { recursive: true })

  const extension = extensionForMimeType(mimeType)
  const fileName = `${randomUUID()}.${extension}`
  await writeFile(join(uploadDir, fileName), image.data)

  const baseUrl = String(config.public.siteUrl || getRequestURL(event).origin)
  return { url: buildPublicUploadUrl(baseUrl, fileName) }
})

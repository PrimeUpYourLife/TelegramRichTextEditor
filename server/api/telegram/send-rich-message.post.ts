import { buildTelegramPayload, normalizeTelegramError, type SendRichMessageBody } from '~/utils/telegramApi'

export default defineEventHandler(async (event) => {
  const body = await readBody<SendRichMessageBody>(event)

  let request: ReturnType<typeof buildTelegramPayload>
  try {
    request = buildTelegramPayload(body)
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The rich message request is invalid.'
    throw createError({ statusCode: 400, statusMessage: message })
  }

  try {
    const result = await $fetch(request.endpoint, {
      method: 'POST',
      body: request.payload
    })

    return { ok: true, result }
  } catch (error) {
    const normalized = normalizeTelegramError(error)
    throw createError({
      statusCode: 502,
      statusMessage: normalized.message,
      data: { errorCode: normalized.errorCode }
    })
  }
})

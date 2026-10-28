import { describe, expect, it } from 'vitest'
import { prepareIncidentPreview } from '../utils/incidentPreview'

const envelope = (content: string) => ({ ok: true, data: { channel: 'telegram', parseMode: 'plain', sent: false, content } })
describe('Context Platform delivery preview', () => {
  it('preserves incident text while preventing HTML and media injection', () => {
    const result = prepareIncidentPreview(envelope('checkout failed\n<img src="https://evil.example/x" onerror="alert(1)"> & evidence'))
    expect(result.errors).toEqual([])
    expect(result.html).toContain('&lt;img')
    expect(result.html).not.toContain('<img')
    expect(result.html).toContain('&amp; evidence')
  })
  it('rejects failed, wrong-channel, already-sent and oversized payloads', () => {
    expect(() => prepareIncidentPreview({ ok: false })).toThrow()
    expect(() => prepareIncidentPreview({ ok: true, data: { ...envelope('x').data, channel: 'discord' } })).toThrow()
    expect(() => prepareIncidentPreview({ ok: true, data: { ...envelope('x').data, sent: true } })).toThrow()
    expect(() => prepareIncidentPreview(envelope('x'.repeat(4097)))).toThrow()
  })
})

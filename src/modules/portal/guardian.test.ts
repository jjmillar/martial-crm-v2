import { describe, expect, it, vi } from 'vitest'

const rpc = vi.hoisted(() => vi.fn())
vi.mock('../../lib/supabase', () => ({ supabase: { rpc } }))
import { requestChild } from './guardian'

const child = { first_name: 'Tomás', middle_name: '', first_last_name: 'Soto', second_last_name: 'Pérez', rut: '44444444-4', email: 't@m.cl', birth_date: '2015-03-01', address: 'Calle 1' }

describe('requestChild', () => {
  it('sends the guardian signed consent with the request', async () => {
    rpc.mockResolvedValue({ error: null })
    const consent = { version: 'v', accepted: true as const, signer_name: 'María', signer_rut: '12345678-5', signer_relation: 'madre' as const, emergency_name: 'M', emergency_phone: '+56912345678', health_notes: null, image_ok: false, signature: 'data:image/png;base64,AA' }
    await requestChild('s', child, consent)
    expect(rpc).toHaveBeenCalledWith('request_child', expect.objectContaining({ p_rut: '44444444-4', p_consent: consent }))
  })
  it('explains a consent refused by the database', async () => {
    rpc.mockResolvedValue({ error: { message: 'a guardian must sign for a minor' } })
    await expect(requestChild('s', child, null)).rejects.toThrow(/consentimiento informado/)
  })
})

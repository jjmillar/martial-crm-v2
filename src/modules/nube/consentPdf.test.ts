import { describe, expect, it } from 'vitest'
import { consentPdf, consentPdfName } from './consentPdf'
import type { SignedConsent } from '../../legal/consentModel'

const latin1 = (b: Uint8Array) => Array.from(b, (c) => String.fromCharCode(c)).join('')
const school = { name: 'Dojo Norte', logo_url: null, address: 'Av. Siempre Viva 123', city: 'Calama' }
const signed: SignedConsent = {
  id: 's1', kind: 'alumno', participant_name: 'Ana Pérez', participant_rut: '111111111', participant_birth: '2014-03-02', minor: true,
  signer_name: 'María Soto', signer_rut: '222222222', signer_relation: 'madre', emergency_name: 'Juan', emergency_phone: '+56 9 1234 5678',
  health_notes: null, signature: 'data:image/png;base64,AAAA', signed_at: '2026-12-01T15:30:00Z', ip: '1.2.3.4',
  items: [
    { title: 'Exoneración de responsabilidad', body: 'Libero a {escuela}.\n\n- Sigo las instrucciones.\n- Aviso si me lesiono.', version: 1, required: true, accepted: true },
    { title: 'Uso de imagen', body: 'Autorizo fotos. '.repeat(400), version: 1, required: false, accepted: false },
  ],
}

describe('signed consent as PDF', () => {
  const s = latin1(consentPdf(signed, school, {}))
  it('carries the school, the participant, every document with its state and the signature block', () => {
    expect(s).toContain('(Dojo Norte)')
    expect(s).toContain('Ana P\xe9rez')
    expect(s).toContain('(Exoneraci\xf3n de responsabilidad)')
    expect(s).toContain('Libero a Dojo Norte.')
    expect(s).toContain('\x95 Sigo las instrucciones.')
    expect(s).toContain('(Aceptado)')
    expect(s).toContain('(No aceptado)')
    expect(s).toContain('Mar\xeda Soto')
    expect(s).toContain('Madre')
    expect(s).toContain('Ley 19.799')
    expect(s).toContain('1.2.3.4')
  })
  it('long texts flow onto more pages, each with its page number', () => {
    const pages = s.match(/\/Type \/Page\b/g)?.length ?? 0
    expect(pages).toBeGreaterThan(1)
    expect(s).toContain(`(P\xe1gina 1 de ${pages})`)
    expect(s).toContain(`(P\xe1gina ${pages} de ${pages})`)
  })
  it('embeds the logo and the signature when given', () => {
    const img = { data: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), width: 20, height: 10 }
    const t = latin1(consentPdf(signed, school, { logo: img, signature: { ...img, width: 40 } }))
    expect(t.match(/\/Subtype \/Image/g)?.length).toBe(2)
  })
  it('file name: kind, participant and date, safe characters', () => {
    expect(consentPdfName(signed)).toBe('Consentimiento alumno - Ana Pérez - 2026-12-01.pdf')
    expect(consentPdfName({ ...signed, kind: 'prueba', participant_name: 'A/B:C' })).toBe('Consentimiento clase de prueba - A B C - 2026-12-01.pdf')
  })
})

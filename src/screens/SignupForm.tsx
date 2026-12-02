import { useState, type FormEvent, type ReactNode } from 'react'
import { Link, useNavigate } from '../lib/nav'
import { useAuth } from '../lib/auth'
import { supabase } from '../lib/supabase'
import { formatRut, normalizeRut } from '../lib/rut'
import { Icon } from '../ui/Icon'
import { todayIso, yearsSince } from '../lib/dates'
import { TermsConsent } from '../legal/TermsConsent'
import { TERMS_VERSION } from '../legal/legal'
import { useQuery } from '@tanstack/react-query'
import { ConsentField } from '../legal/ConsentField'
import { publicConsentDocuments, publicDocsKey } from '../legal/api'
import { consentNeeded, type ConsentInput } from '../legal/consentModel'

const ACTIVE_SCHOOL_KEY = 'mcrm.activeSchool'

type Props = {
  kind: 'ceo' | 'alumno'
  /** Student sign-up: the school (its logo and name go on the informed consent sheet). */
  school?: { id: string; slug: string; name?: string; logo_url?: string | null; address?: string | null; city?: string | null }
  head: ReactNode
  loginTo: string
  /** School sign-up only: switch to "I have a code from my guardian". */
  onClaim?: () => void
}

// Shared sign-up form: CEO on the main site, student on a school's landing page (tied to that school).
export function SignupForm({ kind, school, head, loginTo, onClaim }: Props) {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [f, setF] = useState({ first_name: '', middle_name: '', first_last_name: '', second_last_name: '', rut: '', email: '', phone: '', birth_date: '', address: '', password: '', password2: '' })
  const [show, setShow] = useState(false)
  const [terms, setTerms] = useState(false)
  const [consent, setConsent] = useState<ConsentInput | null>(null)
  const docs = useQuery({ queryKey: publicDocsKey(school?.slug), queryFn: () => publicConsentDocuments(school!.slug), enabled: kind === 'alumno' && Boolean(school) })
  const documents = docs.data ?? []
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const set = (k: keyof typeof f, v: string) => { setF((x) => ({ ...x, [k]: v })); setError(null) }
  const student = kind === 'alumno'
  const age = yearsSince(f.birth_date || null)
  const minor = student && age !== null && age >= 0 && age < 14
  const rutOk = normalizeRut(f.rut)
  // The informed consent is signed for the person creating the account (by a parent or legal representative if under 18).
  const participant = student && f.first_name.trim() && f.first_last_name.trim() && f.second_last_name.trim() && rutOk && f.birth_date && f.birth_date <= todayIso() && f.birth_date >= '1900-01-01'
    ? { name: [f.first_name, f.middle_name, f.first_last_name, f.second_last_name].map((x) => x.trim()).filter(Boolean).join(' '), rut: rutOk, birth: f.birth_date }
    : null

  async function onSubmit(e: FormEvent) {
    e.preventDefault()
    if (!f.first_name.trim() || !f.first_last_name.trim()) return setError(student ? 'Escribe tu nombre y tu apellido paterno.' : 'Escribe tu nombre y apellido.')
    if (student && !f.second_last_name.trim()) return setError('Escribe tu apellido materno.')
    const rut = f.rut.trim() ? normalizeRut(f.rut) : null
    if (student && !rut) return setError('Escribe un RUT válido. Ej: 12.345.678-5')
    if (f.rut.trim() && !rut) return setError('RUT inválido. Ej: 12.345.678-5')
    if (!/^\S+@\S+\.\S+$/.test(f.email.trim())) return setError('Correo inválido.')
    if (student && (!f.birth_date || f.birth_date > todayIso() || f.birth_date < '1900-01-01')) return setError('Indica tu fecha de nacimiento.')
    if (student && !f.address.trim()) return setError('Escribe tu dirección.')
    if (f.password.length < 8) return setError('La contraseña debe tener al menos 8 caracteres.')
    if (f.password !== f.password2) return setError('Las contraseñas no coinciden.')
    if (!terms) return setError('Para crear la cuenta debes aceptar los términos y la política de privacidad.')
    if (student && docs.isLoading) return setError('Cargando el consentimiento informado. Intenta de nuevo en un segundo.')
    if (student && !consent && consentNeeded(documents, 'alumno', participant)) return setError('Falta firmar el consentimiento informado.')
    setBusy(true)
    const { error: fnError } = await supabase.functions.invoke('account-signup', {
      body: { kind, school_slug: school?.slug, first_name: f.first_name, first_last_name: f.first_last_name, rut,
        ...(student ? { middle_name: f.middle_name, second_last_name: f.second_last_name, birth_date: f.birth_date, address: f.address } : {}), email: f.email, phone: f.phone, password: f.password,
        accept_terms: true, terms_version: TERMS_VERSION,
        // Under 14 the data-protection consent comes from the same parent or legal representative who signs the informed consent.
        guardian_consent: minor && consent?.signer_relation !== undefined && consent.signer_relation !== 'titular',
        ...(student ? { consent } : {}) },
    })
    if (fnError) {
      const ctx = (fnError as { context?: Response }).context
      const res = ctx ? await ctx.json().catch(() => null) : null
      setBusy(false)
      return setError(res?.error ?? 'No se pudo crear la cuenta. Intenta de nuevo.')
    }
    if (school) {
      try { localStorage.setItem(ACTIVE_SCHOOL_KEY, school.id) } catch { /* ignore */ }
    }
    const { error: loginError } = await signIn(f.email.trim().toLowerCase(), f.password)
    setBusy(false)
    if (loginError) return setError('Tu cuenta se creó, pero no pudimos iniciar sesión. Entra desde "Iniciar sesión".')
    navigate(student ? '/app' : '/app/escuelas', { replace: true })
  }

  return (
    <form className="auth__card card rise" onSubmit={onSubmit} noValidate>
      <div className="auth__head">{head}</div>
      {student ? (
        <>
          <div className="field"><label htmlFor="r-first">Primer nombre</label><input id="r-first" className="input" autoComplete="given-name" value={f.first_name} onChange={(e) => set('first_name', e.target.value)} /></div>
          <div className="field"><label htmlFor="r-middle">Segundo nombre (opcional)</label><input id="r-middle" className="input" autoComplete="additional-name" value={f.middle_name} onChange={(e) => set('middle_name', e.target.value)} /></div>
          <div className="field"><label htmlFor="r-last">Apellido paterno</label><input id="r-last" className="input" autoComplete="family-name" value={f.first_last_name} onChange={(e) => set('first_last_name', e.target.value)} /></div>
          <div className="field"><label htmlFor="r-last2">Apellido materno</label><input id="r-last2" className="input" autoComplete="off" value={f.second_last_name} onChange={(e) => set('second_last_name', e.target.value)} /></div>
        </>
      ) : (
        <>
          <div className="field"><label htmlFor="r-first">Nombre</label><input id="r-first" className="input" autoComplete="given-name" value={f.first_name} onChange={(e) => set('first_name', e.target.value)} /></div>
          <div className="field"><label htmlFor="r-last">Apellido</label><input id="r-last" className="input" autoComplete="family-name" value={f.first_last_name} onChange={(e) => set('first_last_name', e.target.value)} /></div>
        </>
      )}
      {student && (
        <div className="field">
          <label htmlFor="r-rut">RUT</label>
          <input id="r-rut" className="input" placeholder="12.345.678-5" value={f.rut} onChange={(e) => set('rut', e.target.value)} onBlur={() => { if (normalizeRut(f.rut)) set('rut', formatRut(f.rut)) }} />
        </div>
      )}
      <div className="field"><label htmlFor="r-email">Correo</label><input id="r-email" className="input" type="email" autoComplete="email" value={f.email} onChange={(e) => set('email', e.target.value)} /></div>
      {student && (
        <>
          <div className="field">
            <label htmlFor="r-birth">Fecha de nacimiento{age !== null && age >= 0 ? ` · ${age} ${age === 1 ? 'año' : 'años'}` : ''}</label>
            <input id="r-birth" className="input" type="date" autoComplete="bday" min="1900-01-01" max={todayIso()} value={f.birth_date} onChange={(e) => set('birth_date', e.target.value)} />
          </div>
          <div className="field"><label htmlFor="r-address">Dirección</label><input id="r-address" className="input" autoComplete="street-address" placeholder="Calle, número, comuna" value={f.address} onChange={(e) => set('address', e.target.value)} /></div>
        </>
      )}
      <div className="field"><label htmlFor="r-phone">Teléfono (opcional)</label><input id="r-phone" className="input" type="tel" autoComplete="tel" placeholder="+56 9 1234 5678" value={f.phone} onChange={(e) => set('phone', e.target.value)} /></div>
      <div className="field">
        <label htmlFor="r-pw">Contraseña</label>
        <div className="password">
          <input id="r-pw" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={f.password} onChange={(e) => set('password', e.target.value)} />
          <button type="button" className="password__toggle" onClick={() => setShow((v) => !v)} aria-label={show ? 'Ocultar contraseña' : 'Mostrar contraseña'}><Icon name={show ? 'eyeOff' : 'eye'} /></button>
        </div>
      </div>
      <div className="field"><label htmlFor="r-pw2">Repite la contraseña</label><input id="r-pw2" className="input" type={show ? 'text' : 'password'} autoComplete="new-password" value={f.password2} onChange={(e) => set('password2', e.target.value)} /></div>
      {student && school && (
        <ConsentField
          isolate
          school={{ name: school.name ?? '', logo_url: school.logo_url ?? null, address: school.address, city: school.city }}
          kind="alumno" participant={participant} documents={documents} value={consent} onChange={(v) => { setConsent(v); setError(null) }}
          missing="Completa tu nombre, apellidos, RUT y fecha de nacimiento para firmarlo."
        />
      )}
      <TermsConsent accepted={terms} onAccepted={(v) => { setTerms(v); setError(null) }} />
      {error && <p className="alert" role="alert">{error}</p>}
      <button className="btn" type="submit" disabled={busy}>{busy ? 'Creando cuenta…' : 'Crear cuenta'}</button>
      <p className="hint">¿Ya tienes cuenta? <Link to={loginTo}>Inicia sesión</Link></p>
      {onClaim && <p className="hint">¿Tu apoderado te dio un código? <button type="button" className="link-btn" onClick={onClaim}>Activar mi cuenta con el código</button></p>}
    </form>
  )
}

import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link } from '../lib/nav'
import { formatDate, santiagoDate } from '../lib/dates'
import { Icon } from '../ui/Icon'
import { Modal } from '../ui/Modal'
import { flash } from '../ui/flashEvent'
import { ConsentForm } from './ConsentForm'
import { ConsentSheet } from './ConsentSheet'
import { PrintConsentButton } from './ConsentField'
import { useConsentSchool } from './useConsentSchool'
import { RELATION_LABEL, type SignedConsent } from './consentModel'
import {
  consentStatusKey, latestStudentConsent, myConsentStatus, signStudentConsent, studentConsentKey, trialConsent, trialConsentKey,
} from './api'

const relation = (c: SignedConsent) => RELATION_LABEL[c.signer_relation].split(' (')[0].toLowerCase()

/** Portal: the acting student (own record or a child) has no consent of the current version yet. */
export function PendingConsent({ studentId, child }: { studentId: string | null; child: boolean }) {
  const qc = useQueryClient()
  const { school, arts } = useConsentSchool()
  const status = useQuery({ queryKey: consentStatusKey, queryFn: myConsentStatus })
  const [open, setOpen] = useState(false)
  const [err, setErr] = useState<string | null>(null)
  const row = (status.data ?? []).find((r) => r.student_id === studentId && !r.signed_at)
  const sign = useMutation({
    mutationFn: (v: Parameters<typeof signStudentConsent>[1]) => signStudentConsent(row!.student_id, v),
    onSuccess: async () => {
      setOpen(false)
      flash('Consentimiento firmado. ¡Gracias!')
      await qc.invalidateQueries({ queryKey: consentStatusKey })
      await qc.invalidateQueries({ queryKey: studentConsentKey(row?.student_id) })
    },
    onError: (e: Error) => setErr(e.message),
  })
  if (!row || !school) return null
  const first = row.name.split(' ')[0]
  return (
    <section className="tile tile--wide tile--alert consent-pending rise" aria-labelledby="consent-pending-h">
      <div className="consent-pending__text">
        <h2 className="tile__title" id="consent-pending-h">Falta firmar el consentimiento informado</h2>
        <p className="hint">
          {row.birth_date
            ? child || row.minor ? `${child ? first : 'Eres menor de edad'}: lo firma su madre, padre o representante legal.` : `${school.name} lo necesita para que sigas entrenando. Toma un par de minutos.`
            : 'Antes, completa la fecha de nacimiento en tu ficha.'}
        </p>
      </div>
      {row.birth_date
        ? <button type="button" className="btn" onClick={() => { setErr(null); setOpen(true) }}>Leer y firmar</button>
        : <Link className="btn btn--ghost" to="/app/ajustes#ficha">Completar ficha</Link>}
      <Modal open={open} onClose={() => setOpen(false)} labelledBy="consent-h" wide>
        {row.birth_date && (
          <>
            <ConsentForm
              school={school} arts={arts} kind="alumno" participant={{ name: row.name, birth: row.birth_date }}
              onSigned={(v) => { setErr(null); sign.mutate(v) }} onCancel={() => setOpen(false)}
            />
            {(err || sign.isPending) && <p className={err ? 'alert' : 'hint'} role={err ? 'alert' : 'status'}>{err ?? 'Guardando la firma…'}</p>}
          </>
        )}
      </Modal>
    </section>
  )
}

/** The student's file (school admins): consent state, the signed sheet, and a sheet to sign on paper. */
export function StudentConsent({ student }: { student: { id: string; full_name?: string | null; first_name: string; middle_name?: string | null; first_last_name: string; second_last_name?: string | null; rut?: string | null; birth_date?: string | null } }) {
  const { school, arts } = useConsentSchool()
  const q = useQuery({ queryKey: studentConsentKey(student.id), queryFn: () => latestStudentConsent(student.id) })
  const [open, setOpen] = useState(false)
  const c = q.data
  const name = [student.first_name, student.middle_name, student.first_last_name, student.second_last_name].filter(Boolean).join(' ')
  const minor = c?.minor ?? false
  if (!school) return null
  return (
    <section className="card form-section consent-file" aria-labelledby="consent-file-h">
      <div className="consent-file__head">
        <span className={`consent-field__icon${c ? ' is-ok' : ''}`} aria-hidden="true"><Icon name={c ? 'check' : 'edit'} size={18} /></span>
        <div className="consent-file__text">
          <h2 id="consent-file-h">Consentimiento informado</h2>
          <p className="hint">
            {q.isLoading ? 'Cargando…'
              : c ? `Firmado el ${formatDate(santiagoDate(c.signed_at))} por ${c.signer_name} (${relation(c)})${c.health_notes ? ' · informa temas de salud' : ''}${c.image_ok ? ' · autoriza uso de imagen' : ''}.`
              : 'Sin firmar. Lo verá pendiente al entrar a su cuenta (o su apoderado), o puedes imprimirlo para firmarlo en papel.'}
          </p>
        </div>
      </div>
      <div className="form-actions consent-file__actions">
        {c && <button type="button" className="btn btn--ghost" onClick={() => setOpen(true)}>Ver consentimiento</button>}
        <PrintConsentButton
          school={school} arts={arts} kind="alumno" minor={minor} signed={c ?? undefined}
          participant={c ? undefined : { name, rut: student.rut, birth: student.birth_date ?? '' }}
          label={c ? 'Imprimir o guardar PDF' : 'Imprimir para firmar en papel'}
        />
      </div>
      {c && (
        <Modal open={open} onClose={() => setOpen(false)} label="Consentimiento informado" wide>
          <div className="modal__head">
            <h2>Consentimiento informado</h2>
            <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Cerrar"><Icon name="close" /></button>
          </div>
          <div className="consent-doc consent-doc--full"><ConsentSheet school={school} arts={arts} kind={c.kind} minor={c.minor} signed={c} /></div>
          <div className="form-actions">
            <PrintConsentButton school={school} arts={arts} kind={c.kind} minor={c.minor} signed={c} className="btn" />
            <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>Cerrar</button>
          </div>
        </Modal>
      )}
    </section>
  )
}

/** Asistencia → a trial booking: the consent signed when booking (school admins). */
export function TrialConsentLink({ trialId, name }: { trialId: string; name: string }) {
  const { school, arts } = useConsentSchool()
  const [open, setOpen] = useState(false)
  const q = useQuery({ queryKey: trialConsentKey(trialId), queryFn: () => trialConsent(trialId), enabled: open })
  const c = q.data
  return (
    <>
      <button type="button" className="link-btn" onClick={() => setOpen(true)}>Consentimiento</button>
      <Modal open={open} onClose={() => setOpen(false)} label={`Consentimiento de ${name}`} wide>
        <div className="modal__head">
          <h2>Consentimiento · {name}</h2>
          <button type="button" className="icon-btn" onClick={() => setOpen(false)} aria-label="Cerrar"><Icon name="close" /></button>
        </div>
        {q.isLoading && <p className="hint">Cargando…</p>}
        {q.isSuccess && !c && <p className="hint">Esta reserva se hizo antes de que se pidiera el consentimiento informado.</p>}
        {c && school && (
          <>
            <div className="consent-doc consent-doc--full"><ConsentSheet school={school} arts={arts} kind={c.kind} minor={c.minor} signed={c} /></div>
            <div className="form-actions">
              <PrintConsentButton school={school} arts={arts} kind={c.kind} minor={c.minor} signed={c} className="btn" />
              <button type="button" className="btn btn--ghost" onClick={() => setOpen(false)}>Cerrar</button>
            </div>
          </>
        )}
      </Modal>
    </>
  )
}

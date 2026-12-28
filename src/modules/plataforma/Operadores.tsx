import { useState, type FormEvent } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { flash } from '../../ui/flashEvent'
import { inviteOperator, fetchOperators, operatorsKey, removeOperator, type Operator } from './api'

// Platform admins (odd/tasks/operadores.md). Shown only to the owner (root operator). Nothing public: the owner
// creates the account and the person gets an invitation by email; they set a password and must turn on two-step
// verification before seeing the console. They run the console but cannot invite or remove admins.
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const USERNAME = /^[a-z0-9][a-z0-9._-]{3,31}$/

export function Operadores() {
  const list = useQuery({ queryKey: operatorsKey, queryFn: fetchOperators })
  const [inviting, setInviting] = useState(false)
  const [removing, setRemoving] = useState<Operator | null>(null)
  const ops = list.data ?? []

  return (
    <div className="ops">
      <div className="ops__head">
        <p className="hint">Solo tú puedes invitar o quitar administradores. Entran con su correo, deben activar la verificación en dos pasos y no ven datos de las escuelas.</p>
        <button type="button" className="btn btn--ghost" onClick={() => setInviting(true)}><Icon name="plus" size={16} /> Invitar administrador</button>
      </div>
      {list.isLoading && <p className="hint">Cargando…</p>}
      {list.isError && <p className="alert" role="alert">No se pudo cargar la lista. Vuelve a ingresar con tu código de verificación.</p>}
      <ul className="student-list" data-motion>
        {ops.map((o) => (
          <li key={o.user_id} className="card student-row op-row">
            <span className="student-row__main">
              <strong>{o.username}</strong>
              <span className="hint">{o.email ?? 'Entra con nombre de usuario'}</span>
            </span>
            <span className="cust-row__side">
              {o.is_root ? <span className="tag tag--accent">Tú</span>
                : o.pending ? <span className="tag tag--wait">Invitación enviada</span>
                : o.mfa ? <span className="tag tag--ok">Activo</span>
                : <span className="tag tag--wait">Falta verificación</span>}
              {!o.is_root && (
                <button type="button" className="icon-btn" onClick={() => setRemoving(o)} aria-label={`Quitar a ${o.username}`} title="Quitar acceso">
                  <Icon name="trash" size={18} />
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>

      <Modal open={inviting} onClose={() => setInviting(false)} labelledBy="op-inv-h">
        <InviteForm onDone={() => setInviting(false)} />
      </Modal>
      <Modal open={removing !== null} onClose={() => setRemoving(null)} labelledBy="op-rm-h">
        {removing && <RemoveConfirm key={removing.user_id} op={removing} onDone={() => setRemoving(null)} />}
      </Modal>
    </div>
  )
}

function InviteForm({ onDone }: { onDone: () => void }) {
  const qc = useQueryClient()
  const [email, setEmail] = useState('')
  const [username, setUsername] = useState('')
  const [err, setErr] = useState<string | null>(null)
  const send = useMutation({
    mutationFn: (v: { email: string; username: string }) => inviteOperator(v),
    onSuccess: async (_d, v) => {
      await qc.invalidateQueries({ queryKey: operatorsKey })
      flash(`Invitación enviada a ${v.email}`)
      onDone()
    },
    onError: (e: Error) => setErr(e.message),
  })

  function submit(e: FormEvent) {
    e.preventDefault()
    const v = { email: email.trim().toLowerCase(), username: username.trim().toLowerCase() }
    if (!EMAIL.test(v.email)) return setErr('Revisa el correo.')
    if (!USERNAME.test(v.username)) return setErr('El nombre de usuario debe tener 4 a 32 caracteres: letras minúsculas, números, punto, guion o guion bajo.')
    setErr(null)
    send.mutate(v)
  }

  return (
    <form onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 id="op-inv-h">Invitar administrador</h2>
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="hint ops-modal__lead">Le llega un correo para crear su contraseña. Usa un correo que no tenga cuenta en Código Marcial.</p>
      <div className="form-grid">
        <div className="field field--wide">
          <label htmlFor="op-email">Correo</label>
          <input id="op-email" className="input" type="email" autoComplete="off" maxLength={254} value={email} onChange={(e) => setEmail(e.target.value)} />
        </div>
        <div className="field field--wide">
          <label htmlFor="op-user">Nombre de usuario</label>
          <input id="op-user" className="input" autoComplete="off" autoCapitalize="none" spellCheck={false} maxLength={32} value={username} onChange={(e) => setUsername(e.target.value)} aria-describedby="op-user-hint" />
          <span className="hint" id="op-user-hint">Así aparece en la consola.</span>
        </div>
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button type="submit" className="btn" disabled={send.isPending}>{send.isPending ? 'Enviando…' : 'Enviar invitación'}</button>
        <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
      </div>
    </form>
  )
}

function RemoveConfirm({ op, onDone }: { op: Operator; onDone: () => void }) {
  const qc = useQueryClient()
  const [err, setErr] = useState<string | null>(null)
  const rm = useMutation({
    mutationFn: () => removeOperator(op.user_id),
    onSuccess: async () => {
      await qc.invalidateQueries({ queryKey: operatorsKey })
      flash(`${op.username} ya no es administrador`)
      onDone()
    },
    onError: (e: Error) => setErr(e.message),
  })
  return (
    <div>
      <div className="modal__head">
        <h2 id="op-rm-h">¿Quitar a {op.username}?</h2>
        <button type="button" className="icon-btn" onClick={onDone} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="hint ops-modal__lead">Pierde el acceso a la consola de inmediato y su cuenta se elimina. Puedes volver a invitarlo cuando quieras.</p>
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button type="button" className="btn btn--danger" onClick={() => rm.mutate()} disabled={rm.isPending}>{rm.isPending ? 'Quitando…' : 'Quitar acceso'}</button>
        <button type="button" className="btn btn--ghost" onClick={onDone}>Cancelar</button>
      </div>
    </div>
  )
}

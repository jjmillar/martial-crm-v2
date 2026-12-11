import { useMemo, useState } from 'react'
import { useMutation, useQuery, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { usePersisted } from '../../lib/persist'
import { formatCLP } from '../../lib/money'
import { formatDate, santiagoDate } from '../../lib/dates'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { MoreLink } from '../../ui/MoreLink'
import { ShowMore } from '../../ui/ShowMore'
import { Toggle } from '../../ui/Toggle'
import { useShowMore } from '../../ui/useShowMore'
import { flash } from '../../ui/flashEvent'
import { listStudents, studentsKey } from '../alumnos/api'
import { registerPart, type PayMethod } from '../pagar/api'
import { RegisterPartDialog } from '../pagos/RegisterPart'
import { cancelOrder, catalogKey, ordersKey, placeOrder, setDelivered, type OrderRow, type Product } from './api'
import { cartLines, cartTotal, itemsText, orderState, setQty, type Cart } from './cart'
import { PickList } from './parts'

export type OrderFilter = 'por_entregar' | 'por_pagar' | 'entregados' | 'cancelados' | 'todos'
const filters: { id: OrderFilter; label: string }[] = [
  { id: 'por_entregar', label: 'Por entregar' },
  { id: 'por_pagar', label: 'Por pagar' },
  { id: 'entregados', label: 'Entregados' },
  { id: 'cancelados', label: 'Cancelados' },
  { id: 'todos', label: 'Todos' },
]
const live = (o: OrderRow) => o.status === 'activo' && (o.payment?.status === 'pendiente' || o.payment?.status === 'pagado')
const matches: Record<OrderFilter, (o: OrderRow) => boolean> = {
  por_entregar: (o) => live(o) && !o.delivered_at,
  por_pagar: (o) => live(o) && o.payment?.status === 'pendiente',
  entregados: (o) => live(o) && Boolean(o.delivered_at),
  cancelados: (o) => !live(o),
  todos: () => true,
}
const normalize = (s: string) => s.normalize('NFD').replace(/\p{Diacritic}/gu, '').toLowerCase()
const METHODS: { id: PayMethod; label: string }[] = [{ id: 'efectivo', label: 'Efectivo' }, { id: 'transferencia', label: 'Transferencia' }]

/** Tienda → Pedidos: every order (from the portal or registered here), filter, search and "Nueva venta". */
export function OrdersSection({ orders, products, filter, setFilter }: { orders: UseQueryResult<OrderRow[]>; products: Product[]; filter: OrderFilter; setFilter: (f: OrderFilter) => void }) {
  const [search, setSearch] = usePersisted('tienda.q', '', 'session')
  const { shown, more } = useShowMore('tienda.mostrar', 10)
  const [openId, setOpenId] = useState<string | null>(null)
  const [orderOpen, setOrderOpen] = useState(false)
  const [saleOpen, setSaleOpen] = useState(false)
  const [saleKey, setSaleKey] = useState(0)
  const [part, setPart] = useState<{ paymentId: string; balance: number } | null>(null)
  const qc = useQueryClient()
  const { activeSchool } = useSchool()
  const all = useMemo(() => orders.data ?? [], [orders.data])
  const counts = useMemo(() => Object.fromEntries(filters.map((f) => [f.id, all.filter(matches[f.id]).length])) as Record<OrderFilter, number>, [all])
  const rows = useMemo(() => {
    const needle = normalize(search.trim())
    return all.filter((o) => matches[filter](o) && (!needle || normalize(`${o.student?.full_name ?? ''} ${itemsText(o)}`).includes(needle)))
  }, [all, filter, search])
  const current = all.find((o) => o.id === openId) ?? null
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ordersKey(`school:${activeSchool?.id}`) }),
    qc.invalidateQueries({ queryKey: catalogKey(activeSchool?.id) }),
    qc.invalidateQueries({ queryKey: ['payments'] }),
    qc.invalidateQueries({ queryKey: ['payment-parts-month'] }),
  ])
  const newSale = () => { setSaleKey((k) => k + 1); setSaleOpen(true) }

  return (
    <div className="conta-list">
      {orders.isLoading && <p className="hint">Cargando…</p>}
      {orders.isError && <p className="alert">No se pudieron cargar los pedidos.</p>}
      {orders.data?.length === 0 && (
        <div className="card empty">
          <h2>Aún no hay pedidos</h2>
          <p className="hint">Tus alumnos compran desde su portal, en Tienda. También puedes registrar una venta en la escuela.</p>
          <button type="button" className="btn" onClick={newSale}><Icon name="plus" size={16} /> Nueva venta</button>
        </div>
      )}
      {Boolean(orders.data?.length) && (
        <>
          <div className="toolbar">
            <label className="search">
              <Icon name="search" size={16} />
              <span className="sr-only">Buscar pedido</span>
              <input className="input" type="search" placeholder="Buscar por alumno o producto" value={search} onChange={(e) => setSearch(e.target.value)} />
            </label>
            <button type="button" className="btn" onClick={newSale}><Icon name="plus" size={16} /> Nueva venta</button>
          </div>
          <div className="segmented segmented--wrap segmented--scroll" role="group" aria-label="Filtrar pedidos">
            {filters.map((f) => (
              <button key={f.id} type="button" aria-pressed={filter === f.id} onClick={() => setFilter(f.id)}>{f.label} <span>{counts[f.id]}</span></button>
            ))}
          </div>
        </>
      )}
      {Boolean(orders.data?.length) && rows.length === 0 && <p className="hint">No hay pedidos en este filtro.</p>}
      <ul className="student-list">
        {rows.slice(0, shown).map((o) => {
          const s = orderState(o, o.payment)
          return (
            <li key={o.id}>
              <button type="button" className={`card student-row cust-row shop-order-row${s.key === 'cancelado' ? ' is-off' : ''}`} onClick={() => { setOpenId(o.id); setOrderOpen(true) }}>
                <span className="student-row__main">
                  <strong>{o.student?.full_name ?? 'Alumno'}</strong>
                  <span className="hint">{itemsText(o)} · {formatDate(santiagoDate(o.created_at))}</span>
                </span>
                <span className="cust-row__side">
                  <span className="pay-amount">{formatCLP(o.payment?.amount ?? 0)}</span>
                  <span className={`tag shop-tag shop-tag--${s.tone}`}>{s.label}</span>
                </span>
              </button>
            </li>
          )
        })}
      </ul>
      <ShowMore shown={shown} total={rows.length} onMore={more} label="Mostrar más" />

      <Modal open={orderOpen && Boolean(current)} onClose={() => setOrderOpen(false)} labelledBy="order-h">
        {current && <OrderDetail key={current.id} o={current} onClose={() => setOrderOpen(false)} onChanged={refresh}
          onRegisterPart={(paymentId, balance) => { setOrderOpen(false); setPart({ paymentId, balance }) }} />}
      </Modal>
      <Modal open={saleOpen} onClose={() => setSaleOpen(false)} labelledBy="sale-h">
        <SaleForm key={saleKey} products={products} onClose={() => setSaleOpen(false)} onDone={async (m) => { await refresh(); setSaleOpen(false); flash(m) }} />
      </Modal>
      <RegisterPartDialog open={Boolean(part)} paymentId={part?.paymentId ?? ''} balance={part?.balance ?? 0} onClose={() => setPart(null)}
        onDone={async (m) => { await refresh(); setPart(null); flash(m) }} />
    </div>
  )
}

/** An order in a pop-up: lines, payment, "Entregado", "Registrar pago" and (admins) "Cancelar pedido". */
function OrderDetail({ o, onClose, onChanged, onRegisterPart }: { o: OrderRow; onClose: () => void; onChanged: () => Promise<unknown>; onRegisterPart: (paymentId: string, balance: number) => void }) {
  const { role } = useSchool()
  const isAdmin = role === 'admin' || role === 'ceo'
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState(false)
  const s = orderState(o, o.payment)
  const p = o.payment
  const balance = p && p.status === 'pendiente' ? p.amount - p.paid_amount : 0
  const noMoney = p ? p.status === 'reembolsado' || (p.status !== 'pagado' && p.paid_amount === 0) : true
  // The switch moves at once; if the server refuses, it goes back and says why.
  const [delivered, setDeliveredNow] = useState(Boolean(o.delivered_at))
  const deliver = useMutation({
    mutationFn: (on: boolean) => setDelivered(o.id, on),
    onMutate: (on) => { setErr(null); setDeliveredNow(on) },
    onSuccess: onChanged,
    onError: (e: Error, on) => { setDeliveredNow(!on); setErr(e.message) },
  })
  const cancel = useMutation({ mutationFn: () => cancelOrder(o.id), onMutate: () => setErr(null), onSuccess: async () => { await onChanged(); onClose(); flash('Pedido cancelado.') }, onError: (e: Error) => setErr(e.message) })

  return (
    <div className="sub-form shop-order">
      <div className="modal__head">
        <h2 className="modal__title" id="order-h">Pedido de {o.student?.full_name ?? 'alumno'}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <p className="shop-order__meta">
        <span className={`tag shop-tag shop-tag--${s.tone}`}>{s.label}</span>
        <span className="hint">{formatDate(santiagoDate(o.created_at))}</span>
      </p>
      <ul className="parts__list shop-lines">
        {o.items.map((i) => (
          <li key={i.id} className="parts__row">
            <span className="parts__main"><strong>{i.name}{i.variant_label ? ` · ${i.variant_label}` : ''}</strong><span className="hint">{i.qty} × {formatCLP(i.unit_price)}</span></span>
            <span className="pay-amount">{formatCLP(i.qty * i.unit_price)}</span>
          </li>
        ))}
        <li className="parts__row shop-lines__total"><span>Total</span><span className="pay-amount">{formatCLP(p?.amount ?? 0)}</span></li>
      </ul>
      {p && p.status === 'pendiente' && p.paid_amount > 0 && <p className="hint">Abonado {formatCLP(p.paid_amount)} de {formatCLP(p.amount)}. Falta {formatCLP(balance)}.</p>}
      {o.status === 'activo' && (
        <Toggle checked={delivered} disabled={deliver.isPending} onChange={(v) => deliver.mutate(v)} label="Entregado"
          hint={delivered ? (o.delivered_at ? `Entregado el ${formatDate(santiagoDate(o.delivered_at))}.` : 'Entregado hoy.') : 'Actívalo cuando el alumno reciba sus productos.'} />
      )}
      {err && <p className="alert" role="alert">{err}</p>}
      {o.status === 'activo' && (
        <div className="form-actions">
          {balance > 0 && <button type="button" className="btn" onClick={() => onRegisterPart(p!.id, balance)}><Icon name="wallet" size={16} /> Registrar pago</button>}
          {isAdmin && noMoney && (
            <span className="form-actions__danger">
              {ask ? (
                <>
                  <span className="hint">¿Cancelar el pedido?{o.delivered_at ? '' : ' El stock vuelve a la tienda.'}</span>
                  <button type="button" className="btn btn--danger" disabled={cancel.isPending} onClick={() => cancel.mutate()}>Cancelar pedido</button>
                  <button type="button" className="btn btn--ghost" onClick={() => setAsk(false)}>No</button>
                </>
              ) : (
                <button type="button" className="btn btn--ghost" onClick={() => setAsk(true)}><Icon name="trash" size={16} /> Cancelar pedido</button>
              )}
            </span>
          )}
        </div>
      )}
      {isAdmin && !noMoney && o.status === 'activo' && <p className="hint">Para cancelar un pedido con pagos, primero reembolsa el pago.</p>}
      {p && <MoreLink text="ver el pago" menu="Contabilidad" to={`/app/pagos/${p.id}`} />}
    </div>
  )
}

/** "Nueva venta": a sale at the school to one student; paid now (cash/transfer) and handed over by default. */
function SaleForm({ products, onClose, onDone }: { products: Product[]; onClose: () => void; onDone: (m: string) => Promise<unknown> }) {
  const { activeSchool } = useSchool()
  const schoolId = activeSchool?.id
  const students = useQuery({ queryKey: studentsKey(schoolId), queryFn: () => listStudents(schoolId!), enabled: Boolean(schoolId) })
  const [studentId, setStudentId] = useState('')
  const [search, setSearch] = useState('')
  const [cart, setCart] = useState<Cart>({})
  const [paid, setPaid] = useState(true)
  const [method, setMethod] = useState<PayMethod>('efectivo')
  const [handed, setHanded] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const catalog = { products, variants: products.flatMap((p) => p.variants) }
  const total = cartTotal(cart, catalog)
  const lines = cartLines(cart, catalog)
  const options = useMemo(() => {
    const needle = normalize(search.trim())
    return (students.data ?? []).filter((s) => s.active && (!needle || normalize(s.full_name ?? '').includes(needle)))
  }, [students.data, search])

  const save = useMutation({
    mutationFn: async () => {
      const { orderId, paymentId } = await placeOrder(studentId, cart)
      const done: string[] = []
      try {
        if (paid) { await registerPart(paymentId, total, method, 'Venta en la escuela'); done.push('pagada') }
        if (handed) { await setDelivered(orderId, true); done.push('entregada') }
      } catch (e) {
        throw new Error(`La venta quedó registrada, pero ${(e as Error).message.charAt(0).toLowerCase()}${(e as Error).message.slice(1)} Ábrela en Pedidos para terminar.`)
      }
      return `Venta de ${formatCLP(total)} registrada${done.length ? ` y ${done.join(' y ')}` : ''}.`
    },
    onMutate: () => setErr(null),
    onSuccess: (m) => onDone(m),
    onError: (e: Error) => setErr(e.message),
  })

  return (
    <form className="sub-form" noValidate onSubmit={(e) => { e.preventDefault(); if (!studentId) return setErr('Elige el alumno.'); if (!lines.length) return setErr('Agrega al menos un producto.'); save.mutate() }}>
      <div className="modal__head">
        <h2 className="modal__title" id="sale-h">Nueva venta</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <div className="field">
        <label htmlFor="sale-student">Alumno</label>
        <input className="input" type="search" placeholder="Buscar alumno" aria-label="Buscar alumno" value={search} onChange={(e) => setSearch(e.target.value)} />
        <select id="sale-student" className="input" value={studentId} onChange={(e) => { setStudentId(e.target.value); setErr(null) }}>
          <option value="">Elige un alumno</option>
          {options.map((s) => <option key={s.id} value={s.id}>{s.full_name}</option>)}
        </select>
      </div>
      <div className="field">
        <span className="field__label">Productos</span>
        <PickList products={products} cart={cart} onQty={(id, n) => { const v = catalog.variants.find((x) => x.id === id); if (v) setCart((c) => setQty(c, v, n)) }} />
      </div>
      <p className="shop-total"><span>Total</span><strong>{formatCLP(total)}</strong></p>
      <Toggle checked={paid} onChange={setPaid} label="Ya pagó" hint={paid ? 'El pago queda confirmado al guardar.' : 'Queda por cobrar: el alumno lo verá en sus pagos.'} />
      {paid && (
        <div className="segmented" role="group" aria-label="Medio de pago">
          {METHODS.map((m) => <button key={m.id} type="button" aria-pressed={method === m.id} onClick={() => setMethod(m.id)}>{m.label}</button>)}
        </div>
      )}
      <Toggle checked={handed} onChange={setHanded} label="Entregado ahora" hint="Desactívalo si el alumno lo retira después." />
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={save.isPending}>{save.isPending ? 'Guardando…' : `Registrar venta${total ? ` de ${formatCLP(total)}` : ''}`}</button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
      </div>
    </form>
  )
}

import { useMemo, useState } from 'react'
import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { usePersisted } from '../../lib/persist'
import { formatCLP } from '../../lib/money'
import { formatDate, santiagoDate } from '../../lib/dates'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { ShowMore } from '../../ui/ShowMore'
import { useShowMore } from '../../ui/useShowMore'
import { flash } from '../../ui/flashEvent'
import { PayDialog } from '../pagar/Checkout'
import { cancelOrder, catalogKey, ordersKey, placeOrder, type OrderRow, type Product } from './api'
import { addToCart, cartLines, itemsText, cartTotal, maxQty, orderState, setQty, stockLabel, type Cart } from './cart'
import { useCatalog, useShopOrders } from './data'
import { ProductPhoto, Stepper } from './parts'

/**
 * Tienda for students (and guardians, for the child they are viewing): the school's catalog, a cart, "Comprar" (an
 * order + a payment, paid in the usual "Pagar" pop-up) and "Mis pedidos". Prices and stock are checked again by the DB.
 */
export function StudentShop() {
  const { student, activeSchool } = useSchool()
  const qc = useQueryClient()
  const catalog = useCatalog()
  const orders = useShopOrders({ studentId: student?.id })
  // The cart survives navigation (per school and person) but not a new session.
  const [cart, setCart] = usePersisted<Cart>(`tienda.carrito.${activeSchool?.id}.${student?.id}`, {}, 'session')
  const [cartOpen, setCartOpen] = useState(false)
  const [paying, setPaying] = useState<string | null>(null)
  const [payOpen, setPayOpen] = useState(false)
  const products = useMemo(() => (catalog.data ?? []).filter((p) => p.active && p.variants.some((v) => v.active)), [catalog.data])
  const cat = useMemo(() => ({ products, variants: products.flatMap((p) => p.variants) }), [products])
  const lines = cartLines(cart, cat)
  const total = cartTotal(cart, cat)
  const count = lines.reduce((a, l) => a + l.qty, 0)
  const refresh = () => Promise.all([
    qc.invalidateQueries({ queryKey: ordersKey(`student:${student?.id}`) }),
    qc.invalidateQueries({ queryKey: catalogKey(activeSchool?.id) }),
    qc.invalidateQueries({ queryKey: ['my-payments'] }),
  ])
  const pay = (paymentId: string) => { setPaying(paymentId); setPayOpen(true) }

  const buy = useMutation({
    mutationFn: () => placeOrder(student!.id, Object.fromEntries(lines.map((l) => [l.variantId, l.qty]))),
    onSuccess: async ({ paymentId }) => { setCart({}); setCartOpen(false); await refresh(); pay(paymentId) },
    onError: () => refresh(),
  })

  if (!student) return <p className="page-note">Selecciona una escuela para ver su tienda.</p>
  const open = (orders.data ?? []).filter((o) => o.status === 'activo' && o.payment?.status === 'pendiente')

  return (
    <div className="tienda-st" data-motion>
      <header className="page-head" data-tour="st-tienda">
        <h1>Tienda</h1>
        <p className="hint">Lo que vende {activeSchool?.name ?? 'tu escuela'}. Pides aquí, pagas por transferencia o en efectivo y lo retiras en la escuela.</p>
      </header>

      {catalog.isLoading && <p className="hint">Cargando…</p>}
      {catalog.isError && <p className="alert">No se pudo cargar la tienda.</p>}
      {catalog.isSuccess && products.length === 0 && (
        <div className="card empty">
          <h2>Tu escuela aún no tiene productos</h2>
          <p className="hint">Cuando publique gis, poleras u otros productos, aparecerán aquí para que los pidas.</p>
        </div>
      )}

      {products.length > 0 && (
        <ul className="shop-grid" aria-label="Productos">
          {products.map((p) => <ProductCard key={p.id} p={p} cart={cart} onAdd={(vid, n) => {
            const v = p.variants.find((x) => x.id === vid)!
            setCart((c) => addToCart(c, v, n))
            flash(`${v.label ? `${p.name} ${v.label}` : p.name} en tu carrito.`)
          }} />)}
        </ul>
      )}

      {count > 0 && (
        <div className="shop-cartbar m-in" role="region" aria-label="Carrito">
          <span><strong>{count} {count === 1 ? 'producto' : 'productos'}</strong><span className="hint"> · {formatCLP(total)}</span></span>
          <button type="button" className="btn" onClick={() => setCartOpen(true)}><Icon name="bag" size={16} /> Ver carrito</button>
        </div>
      )}

      <MyOrders orders={orders.data ?? []} loading={orders.isLoading} onPay={pay} onChanged={refresh} openCount={open.length} />

      <Modal open={cartOpen} onClose={() => setCartOpen(false)} labelledBy="cart-h">
        <div className="sub-form">
          <div className="modal__head">
            <h2 className="modal__title" id="cart-h">Tu carrito</h2>
            <button type="button" className="icon-btn" onClick={() => setCartOpen(false)} aria-label="Cerrar"><Icon name="close" /></button>
          </div>
          {lines.length === 0 ? <p className="hint">Tu carrito está vacío.</p> : (
            <ul className="pick-list">
              {lines.map((l) => {
                const p = products.find((x) => x.id === l.productId)!
                return (
                  <li key={l.variantId} className="pick-list__row">
                    <ProductPhoto path={p.photo_path} name={p.name} />
                    <span className="pick-list__main"><strong>{l.name}</strong><span className="hint">{formatCLP(l.price)} c/u · {formatCLP(l.subtotal)}</span></span>
                    <Stepper value={l.qty} max={l.max} label={l.name} onChange={(n) => setCart((c) => setQty(c, { id: l.variantId, stock: l.max }, n))} />
                  </li>
                )
              })}
            </ul>
          )}
          <p className="shop-total"><span>Total</span><strong>{formatCLP(total)}</strong></p>
          <p className="hint">Al comprar, tu pedido queda reservado y se abre el pago. Lo retiras en la escuela.</p>
          {buy.isError && <p className="alert" role="alert">{(buy.error as Error).message}</p>}
          <div className="form-actions">
            <button type="button" className="btn" disabled={!lines.length || buy.isPending} onClick={() => buy.mutate()}>
              {buy.isPending ? 'Reservando…' : `Comprar ${formatCLP(total)}`}
            </button>
            <button type="button" className="btn btn--ghost" onClick={() => setCartOpen(false)}>Seguir mirando</button>
          </div>
        </div>
      </Modal>
      <PayDialog paymentId={paying} open={payOpen} onClose={() => { setPayOpen(false); void refresh() }} />
    </div>
  )
}

/** One product: photo, name, price, description, the variant (talla) as chips, stock and "Agregar". */
function ProductCard({ p, cart, onAdd }: { p: Product; cart: Cart; onAdd: (variantId: string, n: number) => void }) {
  const variants = p.variants.filter((v) => v.active)
  const first = variants.find((v) => maxQty(v) > 0) ?? variants[0]
  const [vid, setVid] = useState(first.id)
  const v = variants.find((x) => x.id === vid) ?? first
  const inCart = cart[v.id] ?? 0
  const left = maxQty(v) - inCart
  const st = stockLabel(v.stock)
  const allOut = variants.every((x) => maxQty(x) === 0)
  const named = variants.length > 1 || Boolean(variants[0]?.label)

  return (
    <li className={`card shop-card${allOut ? ' is-out' : ''}`}>
      <ProductPhoto path={p.photo_path} name={p.name} size="lg" />
      <div className="shop-card__body">
        <div className="shop-card__head">
          <h2 className="shop-card__name">{p.name}</h2>
          <p className="shop-card__price">{formatCLP(p.price)}</p>
        </div>
        {p.description && <p className="hint shop-card__desc">{p.description}</p>}
        {named && (
          <div className="shop-card__variants" role="group" aria-label={`Opciones de ${p.name}`}>
            {variants.map((x) => (
              <button key={x.id} type="button" className="pick-chip" aria-pressed={x.id === v.id} disabled={maxQty(x) === 0}
                onClick={() => setVid(x.id)} title={maxQty(x) === 0 ? 'Agotado' : undefined}>{x.label || 'Única'}</button>
            ))}
          </div>
        )}
        <div className="shop-card__foot">
          <span className={`hint${v.stock === 0 ? ' shop-card__out' : ''}`}>{inCart ? `${inCart} en tu carrito` : st ?? ''}</span>
          <button type="button" className="btn btn--ghost" disabled={left <= 0} onClick={() => onAdd(v.id, 1)}>
            {maxQty(v) === 0 ? 'Agotado' : left <= 0 ? 'Máximo en el carrito' : <><Icon name="plus" size={16} /> Agregar</>}
          </button>
        </div>
      </div>
    </li>
  )
}

/** "Mis pedidos": unpaid ones first with "Pagar", then the rest (last 3, then more). */
function MyOrders({ orders, loading, onPay, onChanged, openCount }: { orders: OrderRow[]; loading: boolean; onPay: (paymentId: string) => void; onChanged: () => Promise<unknown>; openCount: number }) {
  const { shown, more } = useShowMore('tienda.mis-pedidos', 3)
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState<string | null>(null)
  const cancel = useMutation({ mutationFn: (id: string) => cancelOrder(id), onMutate: () => setErr(null), onSuccess: async () => { setAsk(null); await onChanged(); flash('Pedido cancelado.') }, onError: (e: Error) => setErr(e.message) })
  const sorted = [...orders].sort((a, b) => Number(orderState(b, b.payment).key === 'por_pagar') - Number(orderState(a, a.payment).key === 'por_pagar'))
  if (loading || orders.length === 0) return null

  return (
    <section className="pp-section" aria-labelledby="mis-pedidos-h">
      <div className="pp-section__head">
        <div>
          <h2 id="mis-pedidos-h">Mis pedidos</h2>
          {openCount > 0 && <p className="hint">{openCount === 1 ? 'Tienes un pedido por pagar.' : `Tienes ${openCount} pedidos por pagar.`} Si ya pagaste, avisa con «Pagar» → «Ya pagué».</p>}
        </div>
      </div>
      {err && <p className="alert" role="alert">{err}</p>}
      <ul className="student-list">
        {sorted.slice(0, shown).map((o) => {
          const s = orderState(o, o.payment)
          const p = o.payment
          const canCancel = s.key === 'por_pagar' && !o.delivered_at && p && p.paid_amount === 0
          return (
            <li key={o.id} className={`card student-row shop-my-order${s.key === 'cancelado' ? ' is-off' : ''}`}>
              <span className="student-row__main">
                <strong>{itemsText(o)}</strong>
                <span className="hint">{formatDate(santiagoDate(o.created_at))} · {formatCLP(p?.amount ?? 0)}</span>
              </span>
              <span className="cust-row__side">
                <span className={`tag shop-tag shop-tag--${s.tone}`}>{s.label}</span>
                {s.key === 'por_pagar' && p && <button type="button" className="btn" onClick={() => onPay(p.id)}><Icon name="wallet" size={16} /> Pagar</button>}
                {canCancel && ask !== o.id && <button type="button" className="btn btn--ghost" onClick={() => setAsk(o.id)}>Cancelar</button>}
                {canCancel && ask === o.id && (
                  <>
                    <button type="button" className="btn btn--danger" disabled={cancel.isPending} onClick={() => cancel.mutate(o.id)}>Sí, cancelar</button>
                    <button type="button" className="btn btn--ghost" onClick={() => setAsk(null)}>No</button>
                  </>
                )}
              </span>
            </li>
          )
        })}
      </ul>
      <ShowMore shown={shown} total={sorted.length} onMore={more} label="Mostrar más" />
    </section>
  )
}

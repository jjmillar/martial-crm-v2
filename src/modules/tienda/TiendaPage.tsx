import { useEffect, useMemo } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation } from '../../lib/nav'
import { usePersisted } from '../../lib/persist'
import { useSchool } from '../../lib/school'
import { monthTitle, todayIso } from '../../lib/dates'
import { formatCLP } from '../../lib/money'
import { Acc } from '../../ui/Accordion'
import { Icon, type IconName } from '../../ui/Icon'
import { openFromHash } from '../../ui/openFromHash'
import { listApprovedParts } from '../pagar/api'
import { useEgresos } from '../egresos/data'
import { shopStats } from './cart'
import { useCatalog, useShopOrders } from './data'
import { OrdersSection, type OrderFilter } from './OrdersSection'
import { ProductsSection } from './ProductsSection'
import { StudentShop } from './StudentShop'

const plural = (n: number, one: string, many: string) => `${n} ${n === 1 ? one : many}`
/** −$65.000 (a real minus sign before the peso sign). */
const signedCLP = (n: number) => (n < 0 ? `−${formatCLP(-n)}` : formatCLP(n))

/** /app/tienda: students buy, staff sell. */
export function TiendaRoute() {
  const { role } = useSchool()
  if (role === 'alumno') return <StudentShop />
  return role ? <TiendaPage /> : null
}

function openSection(id: string) {
  history.replaceState(null, '', `#${id}`)
  openFromHash(`#${id}`)
}

/**
 * Tienda (staff): the month on top (sales, still owed, to deliver, result after stock purchases), then the orders and
 * the catalog. Every sale is a payment, so it also counts in Contabilidad; stock purchases are expenses (Mercadería).
 */
function TiendaPage() {
  const { activeSchool, role } = useSchool()
  const location = useLocation()
  const schoolId = activeSchool?.id
  const isAdmin = role === 'admin' || role === 'ceo'
  const catalog = useCatalog()
  const orders = useShopOrders({ schoolId })
  const month = todayIso().slice(0, 7)
  const parts = useQuery({ queryKey: ['payment-parts-month', schoolId, month], queryFn: () => listApprovedParts(schoolId!, `${month}-01`), enabled: Boolean(schoolId) && isAdmin })
  const egr = useEgresos()
  const [filter, setFilter] = usePersisted<OrderFilter>('tienda.pedidos', 'por_entregar')

  useEffect(() => {
    const t = setTimeout(() => openFromHash(location.hash), 50)
    return () => clearTimeout(t)
  }, [location.hash])

  const st = useMemo(() => {
    if (!orders.data) return null
    const payments = orders.data.flatMap((o) => (o.payment ? [o.payment] : []))
    return shopStats({ month, payments, parts: parts.data ?? [], orders: orders.data, expenses: egr.expenses.data ?? [] })
  }, [orders.data, parts.data, egr.expenses.data, month])
  const monthOrders = orders.data?.filter((o) => o.status === 'activo' && o.created_at.slice(0, 7) === month).length ?? 0
  const products = catalog.data ?? []
  const active = products.filter((p) => p.active).length
  const soldOut = products.filter((p) => p.active && p.variants.some((v) => v.active) && p.variants.filter((v) => v.active).every((v) => v.stock === 0)).length

  if (!activeSchool) return <p className="page-note">Selecciona una escuela para ver su tienda.</p>
  const loading = 'Cargando…'

  return (
    <div className="miembros contabilidad tienda">
      <header className="page-head">
        <h1>Tienda</h1>
        <p className="hint">Lo que vendes a tus alumnos. Cada venta es un pago: entra a Contabilidad como cualquier ingreso.</p>
      </header>

      <section className="conta-kpis" aria-label={`Resumen de ${monthTitle(todayIso())}`}>
        {isAdmin ? (
          <Kpi icon="wallet" label={`Ventas · ${monthTitle(todayIso())}`} value={st ? formatCLP(st.sales) : '—'}
            hint={st ? plural(st.salesCount, 'pedido pagado o abonado', 'pedidos pagados o abonados') : loading}
            onClick={() => { setFilter('todos'); openSection('pedidos') }} />
        ) : (
          <Kpi icon="bag" label={`Pedidos · ${monthTitle(todayIso())}`} value={orders.data ? String(monthOrders) : '—'}
            hint="Sin contar los cancelados" onClick={() => { setFilter('todos'); openSection('pedidos') }} />
        )}
        <Kpi icon="clock" label="Por cobrar" value={st ? formatCLP(st.owed) : '—'} tone={st?.owedCount ? 'warn' : undefined}
          hint={st ? plural(st.owedCount, 'pedido sin pagar', 'pedidos sin pagar') : loading}
          onClick={() => { setFilter('por_pagar'); openSection('pedidos') }} />
        <Kpi icon="bag" label="Por entregar" value={st ? String(st.toDeliver) : '—'} tone={st?.toDeliver ? 'warn' : undefined}
          hint={st ? (st.toDeliver ? 'Pedidos que el alumno aún no recibe' : 'Todo entregado') : loading}
          onClick={() => { setFilter('por_entregar'); openSection('pedidos') }} />
        {isAdmin ? (
          <Kpi icon="bank" label="Resultado del mes" value={st && egr.expenses.data ? signedCLP(st.result) : '—'} tone={st && st.result < 0 ? 'warn' : undefined}
            hint={st && egr.expenses.data ? `Ventas − compras de mercadería (${formatCLP(st.purchases)})` : loading}
            onClick={() => openSection('productos')} />
        ) : (
          <Kpi icon="tag" label="Productos" value={catalog.data ? String(active) : '—'}
            hint={catalog.data ? (soldOut ? plural(soldOut, 'agotado', 'agotados') : 'Ninguno agotado') : loading}
            onClick={() => openSection('productos')} />
        )}
      </section>

      <div className="miembros__sections">
        <Acc id="pedidos" icon="bag" title="Pedidos"
          hint={st ? `${plural(st.toDeliver, 'por entregar', 'por entregar')} · ${formatCLP(st.owed)} por cobrar` : loading}>
          <OrdersSection orders={orders} products={products} filter={filter} setFilter={setFilter} />
        </Acc>
        <Acc id="productos" icon="tag" title="Productos"
          hint={catalog.data ? `${plural(active, 'activo', 'activos')}${soldOut ? ` · ${plural(soldOut, 'agotado', 'agotados')}` : ''}` : loading}>
          <ProductsSection catalog={catalog} />
        </Acc>
      </div>
    </div>
  )
}

function Kpi({ icon, label, value, hint, onClick, tone }: { icon: IconName; label: string; value: string; hint: string; onClick: () => void; tone?: 'warn' }) {
  return (
    <button type="button" className={`card conta-kpi${tone ? ` is-${tone}` : ''}`} onClick={onClick}>
      <span className="conta-kpi__label"><Icon name={icon} size={16} /> {label}</span>
      <strong>{value}</strong>
      <span className="hint">{hint}</span>
    </button>
  )
}

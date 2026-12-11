import { useAvatarUrl } from '../../lib/avatars'
import { formatCLP } from '../../lib/money'
import { Icon } from '../../ui/Icon'
import type { Product } from './api'
import { maxQty, stockLabel, type Cart } from './cart'

/** A product's photo (private bucket, signed URL) or a quiet placeholder. */
export function ProductPhoto({ path, name, size = 'sm' }: { path: string | null; name: string; size?: 'sm' | 'lg' }) {
  const url = useAvatarUrl(path)
  return (
    <span className={`shop-photo shop-photo--${size}`}>
      {url ? <img src={url} alt="" loading="lazy" /> : <Icon name="bag" size={size === 'lg' ? 28 : 18} />}
      <span className="sr-only">{name}</span>
    </span>
  )
}

/** − n + for one variant; the + stops at the stock (and at 20). */
export function Stepper({ value, max, onChange, label }: { value: number; max: number; onChange: (n: number) => void; label: string }) {
  return (
    <span className="stepper" role="group" aria-label={`Cantidad de ${label}`}>
      <button type="button" className="icon-btn" aria-label={`Quitar una unidad de ${label}`} disabled={value <= 0} onClick={() => onChange(value - 1)}>−</button>
      <output aria-live="polite">{value}</output>
      <button type="button" className="icon-btn" aria-label={`Agregar una unidad de ${label}`} disabled={value >= max} onClick={() => onChange(value + 1)}><Icon name="plus" size={16} /></button>
    </span>
  )
}

/**
 * Compact catalog for the school's "Nueva venta": one row per variant (photo, name, price, stock) with its stepper.
 * Only active products and variants.
 */
export function PickList({ products, cart, onQty }: { products: Product[]; cart: Cart; onQty: (variantId: string, qty: number) => void }) {
  const rows = products.filter((p) => p.active).flatMap((p) => p.variants.filter((v) => v.active).map((v) => ({ p, v })))
  if (!rows.length) return <p className="hint">No hay productos activos. Créalos en Productos.</p>
  return (
    <ul className="pick-list">
      {rows.map(({ p, v }) => {
        const name = v.label ? `${p.name} · ${v.label}` : p.name
        const st = stockLabel(v.stock)
        const out = maxQty(v) === 0
        return (
          <li key={v.id} className={`pick-list__row${out ? ' is-out' : ''}`}>
            <ProductPhoto path={p.photo_path} name={p.name} />
            <span className="pick-list__main">
              <strong>{name}</strong>
              <span className="hint">{formatCLP(p.price)}{st ? ` · ${st}` : ''}</span>
            </span>
            <Stepper value={cart[v.id] ?? 0} max={maxQty(v)} label={name} onChange={(n) => onQty(v.id, n)} />
          </li>
        )
      })}
    </ul>
  )
}

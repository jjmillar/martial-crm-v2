import { useRef, useState, type FormEvent } from 'react'
import { useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { formatCLP, parseCLP } from '../../lib/money'
import { savePhoto, squareJpeg, useAvatarUrl } from '../../lib/avatars'
import { Icon } from '../../ui/Icon'
import { Modal } from '../../ui/Modal'
import { Toggle } from '../../ui/Toggle'
import { flash } from '../../ui/flashEvent'
import { expensesKey } from '../egresos/api'
import { catalogKey, deleteProduct, productFolder, restock, saveProduct, setProductPhoto, type Product, type VariantInput } from './api'
import { stockLabel } from './cart'
import { ProductPhoto } from './parts'
import { useObjectUrl } from '../../ui/useObjectUrl'

const stockSummary = (p: Product) => {
  const vs = p.variants.filter((v) => v.active)
  if (!vs.length) return 'Sin variantes activas'
  if (vs.every((v) => v.stock === null)) return 'Sin control de stock'
  if (vs.length === 1 && !vs[0].label) return `Stock ${vs[0].stock}`
  return vs.map((v) => `${v.label || 'Única'} ${v.stock ?? '∞'}`).join(' · ')
}

/** Tienda → Productos: the catalog. Admins create and edit products and restock; the rest of the staff only look. */
export function ProductsSection({ catalog }: { catalog: UseQueryResult<Product[]> }) {
  const { role, activeSchool } = useSchool()
  const isAdmin = role === 'admin' || role === 'ceo'
  const qc = useQueryClient()
  const [edit, setEdit] = useState<{ p: Product | null; key: string } | null>(null)
  const [editOpen, setEditOpen] = useState(false)
  const [stockOpen, setStockOpen] = useState(false)
  const [stockKey, setStockKey] = useState(0)
  const list = catalog.data ?? []
  const refresh = () => qc.invalidateQueries({ queryKey: catalogKey(activeSchool?.id) })
  const open = (p: Product | null) => { setEdit({ p, key: p?.id ?? `new-${Date.now()}` }); setEditOpen(true) }
  const canRestock = list.some((p) => p.variants.some((v) => v.stock !== null))

  return (
    <div className="conta-list">
      {catalog.isLoading && <p className="hint">Cargando…</p>}
      {catalog.isError && <p className="alert">No se pudieron cargar los productos.</p>}
      {catalog.data?.length === 0 && (
        <div className="card empty">
          <h2>Tu tienda está vacía</h2>
          <p className="hint">{isAdmin ? 'Agrega lo que vendes (gis, rashguards, cinturones, bebidas) con su precio, tallas y stock. Tus alumnos lo verán en su portal.' : 'Un administrador de la escuela puede agregar productos.'}</p>
          {isAdmin && <button type="button" className="btn" onClick={() => open(null)}><Icon name="plus" size={16} /> Nuevo producto</button>}
        </div>
      )}
      {isAdmin && list.length > 0 && (
        <div className="toolbar toolbar--end">
          {canRestock && <button type="button" className="btn btn--ghost" onClick={() => { setStockKey((k) => k + 1); setStockOpen(true) }}>Reponer stock</button>}
          <button type="button" className="btn" onClick={() => open(null)}><Icon name="plus" size={16} /> Nuevo producto</button>
        </div>
      )}
      <ul className="student-list">
        {list.map((p) => {
          const out = p.active && p.variants.some((v) => v.active) && p.variants.filter((v) => v.active).every((v) => v.stock === 0)
          const low = !out && p.variants.some((v) => v.active && v.stock !== null && v.stock > 0 && v.stock <= 2)
          const body = (
            <>
              <ProductPhoto path={p.photo_path} name={p.name} />
              <span className="student-row__main">
                <strong>{p.name}</strong>
                <span className="hint">{stockSummary(p)}</span>
              </span>
              <span className="cust-row__side">
                <span className="pay-amount">{formatCLP(p.price)}</span>
                {!p.active ? <span className="tag shop-tag shop-tag--muted">Oculto</span>
                  : out ? <span className="tag shop-tag shop-tag--warn">Agotado</span>
                  : low ? <span className="tag shop-tag shop-tag--warn">Poco stock</span> : null}
              </span>
            </>
          )
          return (
            <li key={p.id}>
              {isAdmin
                ? <button type="button" className={`card student-row cust-row shop-product-row${p.active ? '' : ' is-off'}`} onClick={() => open(p)}>{body}</button>
                : <div className={`card student-row shop-product-row${p.active ? '' : ' is-off'}`}>{body}</div>}
            </li>
          )
        })}
      </ul>

      <Modal open={editOpen} onClose={() => setEditOpen(false)} labelledBy="prod-h">
        {edit && <ProductForm key={edit.key} product={edit.p} onClose={() => setEditOpen(false)} onDone={async (m) => { await refresh(); setEditOpen(false); flash(m) }} />}
      </Modal>
      <Modal open={stockOpen} onClose={() => setStockOpen(false)} labelledBy="stock-h">
        <RestockForm key={stockKey} products={list} onClose={() => setStockOpen(false)}
          onDone={async (m) => { await Promise.all([refresh(), qc.invalidateQueries({ queryKey: expensesKey(activeSchool?.id) })]); setStockOpen(false); flash(m) }} />
      </Modal>
    </div>
  )
}

type Row = VariantInput & { key: string; stockText: string }
let seq = 0
const newRow = (label = ''): Row => ({ key: `n${++seq}`, label, stock: 0, active: true, stockText: '0' })

/** New or existing product: photo, name, price, description, visible, stock control and its variants (tallas…). */
function ProductForm({ product, onClose, onDone }: { product: Product | null; onClose: () => void; onDone: (m: string) => Promise<unknown> }) {
  const { activeSchool } = useSchool()
  const schoolId = activeSchool!.id
  const [name, setName] = useState(product?.name ?? '')
  const [price, setPrice] = useState(product ? formatCLP(product.price) : '')
  const [description, setDescription] = useState(product?.description ?? '')
  const [active, setActive] = useState(product?.active ?? true)
  const [tracked, setTracked] = useState(product ? product.variants.some((v) => v.stock !== null) : true)
  const [rows, setRows] = useState<Row[]>(() => product?.variants.length
    ? product.variants.map((v) => ({ id: v.id, key: v.id, label: v.label, stock: v.stock, active: v.active, stockText: v.stock === null ? '' : String(v.stock) }))
    : [newRow()])
  const [photo, setPhoto] = useState<Blob | null | undefined>(undefined) // undefined = unchanged, null = remove
  const [err, setErr] = useState<string | null>(null)
  const [ask, setAsk] = useState(false)
  const file = useRef<HTMLInputElement>(null)
  const currentUrl = useAvatarUrl(product?.photo_path)
  const previewUrl = useObjectUrl(photo ?? null)
  const shownUrl = photo === undefined ? currentUrl : previewUrl
  const several = rows.length > 1
  const set = (key: string, patch: Partial<Row>) => setRows((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  const save = useMutation({
    mutationFn: async () => {
      const n = parseCLP(price)
      if (!name.trim()) throw new Error('Escribe el nombre del producto.')
      if (!n || !(n > 0)) throw new Error('Escribe el precio.')
      const labels = rows.map((r) => r.label.trim())
      if (several && labels.some((l) => !l)) throw new Error('Ponle nombre a cada variante (por ejemplo A1, M o Rojo).')
      if (new Set(labels.map((l) => l.toLowerCase())).size !== labels.length) throw new Error('Dos variantes tienen el mismo nombre.')
      const variants = rows.map((r) => {
        const s = tracked ? Number.parseInt(r.stockText || '0', 10) : null
        if (s !== null && (!Number.isFinite(s) || s < 0)) throw new Error('El stock debe ser 0 o más.')
        return { id: r.id, label: r.label, stock: s, active: r.active }
      })
      const id = await saveProduct(schoolId, product?.id ?? null, { name, description, price: n, active, variants })
      if (photo !== undefined) await savePhoto({ folder: productFolder(schoolId, id), photo, old: product?.photo_path, apply: (path) => setProductPhoto(id, path) })
      return product ? `${name.trim()} guardado.` : `${name.trim()} agregado a la tienda.`
    },
    onMutate: () => setErr(null),
    onSuccess: (m) => onDone(m),
    onError: (e: Error) => setErr(e.message),
  })
  const remove = useMutation({
    mutationFn: () => deleteProduct(product!.id),
    onSuccess: () => onDone(`${product!.name} eliminado. Los pedidos anteriores se mantienen.`),
    onError: (e: Error) => setErr(e.message),
  })

  async function pick(f: File | undefined) {
    if (!f) return
    try { setPhoto(await squareJpeg(f)) } catch (e) { setErr((e as Error).message) }
  }
  const submit = (e: FormEvent) => { e.preventDefault(); save.mutate() }

  return (
    <form className="sub-form" onSubmit={submit} noValidate>
      <div className="modal__head">
        <h2 className="modal__title" id="prod-h">{product ? 'Producto' : 'Nuevo producto'}</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <div className="shop-photo-field">
        <span className="shop-photo shop-photo--lg">{shownUrl ? <img src={shownUrl} alt="" /> : <Icon name="image" size={28} />}</span>
        <span className="shop-photo-field__actions">
          <button type="button" className="btn btn--ghost" onClick={() => file.current?.click()}><Icon name="camera" size={16} /> {shownUrl ? 'Cambiar foto' : 'Subir foto'}</button>
          {shownUrl && <button type="button" className="btn btn--ghost" onClick={() => setPhoto(null)}>Quitar</button>}
          <input ref={file} type="file" accept="image/*" hidden onChange={(e) => { void pick(e.target.files?.[0]); e.target.value = '' }} />
        </span>
      </div>
      <div className="form-grid">
        <div className="field field--wide">
          <label htmlFor="pr-name">Nombre</label>
          <input id="pr-name" className="input" maxLength={80} value={name} placeholder="Ej: Gi blanco" onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="field">
          <label htmlFor="pr-price">Precio</label>
          <input id="pr-price" className="input" inputMode="numeric" value={price} placeholder="$0" onChange={(e) => setPrice(e.target.value)}
            onBlur={() => { const n = parseCLP(price); if (n) setPrice(formatCLP(n)) }} />
        </div>
        <div className="field field--wide">
          <label htmlFor="pr-desc">Descripción (opcional)</label>
          <textarea id="pr-desc" className="input" rows={2} maxLength={400} value={description} placeholder="Ej: Algodón 450 g, incluye cinturón blanco" onChange={(e) => setDescription(e.target.value)} />
        </div>
      </div>
      <Toggle checked={active} onChange={setActive} label="Visible en la tienda" hint={active ? 'Tus alumnos lo ven en su portal.' : 'Oculto: nadie puede comprarlo.'} />
      <Toggle checked={tracked} onChange={setTracked} label="Controlar stock" hint={tracked ? 'Al pedir se descuenta; sin stock aparece agotado.' : 'Siempre disponible (bebidas, servicios…).'} />

      <fieldset className="shop-variants">
        <legend className="field__label">{several ? 'Variantes' : 'Tallas o variantes'}</legend>
        {rows.map((r) => (
          <div key={r.key} className="shop-variant">
            <input className="input" aria-label="Nombre de la variante" maxLength={40} placeholder={several ? 'Ej: A1, M, Rojo' : 'Única (opcional)'} value={r.label} onChange={(e) => set(r.key, { label: e.target.value })} />
            {tracked && (
              <input className="input shop-variant__stock" aria-label={`Stock de ${r.label || 'la variante'}`} inputMode="numeric" value={r.stockText}
                onChange={(e) => set(r.key, { stockText: e.target.value.replace(/\D/g, '').slice(0, 6) })} />
            )}
            {several && <button type="button" className="icon-btn" aria-label={`Quitar ${r.label || 'variante'}`} onClick={() => setRows((rs) => rs.filter((x) => x.key !== r.key))}><Icon name="close" size={16} /></button>}
          </div>
        ))}
        <button type="button" className="link-btn" onClick={() => setRows((rs) => [...rs, newRow()])}><Icon name="plus" size={14} /> Agregar talla o variante</button>
        {tracked && <span className="hint">El número es cuántas unidades tienes. Para sumar una compra con su costo usa «Reponer stock».</span>}
      </fieldset>

      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={save.isPending}>{save.isPending ? 'Guardando…' : product ? 'Guardar' : 'Agregar producto'}</button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
        {product && (
          <span className="form-actions__danger">
            {ask ? (
              <>
                <span className="hint">¿Eliminar {product.name}?</span>
                <button type="button" className="btn btn--danger" disabled={remove.isPending} onClick={() => remove.mutate()}>Eliminar</button>
                <button type="button" className="btn btn--ghost" onClick={() => setAsk(false)}>No</button>
              </>
            ) : (
              <button type="button" className="btn btn--ghost" onClick={() => setAsk(true)}><Icon name="trash" size={16} /> Eliminar</button>
            )}
          </span>
        )}
      </div>
    </form>
  )
}

/** "Reponer stock": units in, and optionally the purchase as an expense (Contabilidad → Egresos, Mercadería). */
function RestockForm({ products, onClose, onDone }: { products: Product[]; onClose: () => void; onDone: (m: string) => Promise<unknown> }) {
  const options = products.flatMap((p) => p.variants.filter((v) => v.stock !== null).map((v) => ({ id: v.id, name: v.label ? `${p.name} · ${v.label}` : p.name, stock: v.stock! })))
  const [variantId, setVariantId] = useState(options[0]?.id ?? '')
  const [qty, setQty] = useState('')
  const [cost, setCost] = useState('')
  const [paid, setPaid] = useState(true)
  const [err, setErr] = useState<string | null>(null)
  const chosen = options.find((o) => o.id === variantId)
  const n = Number.parseInt(qty, 10)
  const c = parseCLP(cost)

  const save = useMutation({
    mutationFn: async () => {
      if (!chosen) throw new Error('Elige el producto.')
      if (!Number.isFinite(n) || n < 1) throw new Error('Escribe cuántas unidades llegaron.')
      if (cost.trim() && (!c || !(c > 0))) throw new Error('Revisa el costo total (o déjalo vacío).')
      await restock(chosen.id, n, cost.trim() ? c : null, paid)
      return `${n} ${n === 1 ? 'unidad' : 'unidades'} de ${chosen.name} en stock (ahora ${chosen.stock + n}).${cost.trim() ? ` Compra de ${formatCLP(c)} en Egresos${paid ? '' : ', por pagar'}.` : ''}`
    },
    onMutate: () => setErr(null),
    onSuccess: (m) => onDone(m),
    onError: (e: Error) => setErr(e.message),
  })

  return (
    <form className="sub-form" noValidate onSubmit={(e) => { e.preventDefault(); save.mutate() }}>
      <div className="modal__head">
        <h2 className="modal__title" id="stock-h">Reponer stock</h2>
        <button type="button" className="icon-btn" onClick={onClose} aria-label="Cerrar"><Icon name="close" /></button>
      </div>
      <div className="field">
        <label htmlFor="rs-variant">Producto</label>
        <select id="rs-variant" className="input" value={variantId} onChange={(e) => setVariantId(e.target.value)}>
          {options.map((o) => <option key={o.id} value={o.id}>{o.name} — {stockLabel(o.stock)?.toLowerCase()}</option>)}
        </select>
      </div>
      <div className="form-grid">
        <div className="field">
          <label htmlFor="rs-qty">Unidades que llegaron</label>
          <input id="rs-qty" className="input" inputMode="numeric" value={qty} placeholder="0" onChange={(e) => setQty(e.target.value.replace(/\D/g, '').slice(0, 5))} />
        </div>
        <div className="field">
          <label htmlFor="rs-cost">Costo total (opcional)</label>
          <input id="rs-cost" className="input" inputMode="numeric" value={cost} placeholder="$0" onChange={(e) => setCost(e.target.value)}
            onBlur={() => { if (c) setCost(formatCLP(c)) }} />
        </div>
      </div>
      <p className="hint">Con el costo, la compra queda en Contabilidad → Egresos (Mercadería) y se descuenta del resultado de la tienda.</p>
      {cost.trim() !== '' && (
        <Toggle checked={paid} onChange={setPaid} label="Ya está pagado" hint={paid ? 'Queda como egreso pagado.' : 'Queda como egreso pendiente por pagar.'} />
      )}
      {err && <p className="alert" role="alert">{err}</p>}
      <div className="form-actions">
        <button className="btn" type="submit" disabled={save.isPending}>{save.isPending ? 'Guardando…' : Number.isFinite(n) && n > 0 ? `Sumar ${n} ${n === 1 ? 'unidad' : 'unidades'}` : 'Sumar unidades'}</button>
        <button type="button" className="btn btn--ghost" onClick={onClose}>Cancelar</button>
      </div>
    </form>
  )
}

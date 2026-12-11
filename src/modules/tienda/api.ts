import { supabase } from '../../lib/supabase'
import type { ShopOrder, ShopOrderItem, ShopProduct, ShopVariant } from '../../lib/database.types'
import type { Cart } from './cart'
import { toItems } from './cart'

// Tienda data: the catalog (RLS: students only get active products of their schools), orders (read only; written by
// the shop_* RPCs) and the admin's catalog edits. Product photos use the avatars bucket (<school>/products/<id>/…).

export type Product = ShopProduct & { variants: ShopVariant[] }
export type OrderRow = ShopOrder & {
  items: Pick<ShopOrderItem, 'id' | 'name' | 'variant_label' | 'unit_price' | 'qty'>[]
  payment: { id: string; amount: number; paid_amount: number; status: string; kind: string; paid_at: string | null; method: string } | null
  student: { id: string; full_name: string | null } | null
}

export const catalogKey = (schoolId: string | undefined) => ['shop-catalog', schoolId] as const
export const ordersKey = (k: string | undefined) => ['shop-orders', k] as const
export const productFolder = (schoolId: string, productId: string) => `${schoolId}/products/${productId}`

export async function listCatalog(schoolId: string): Promise<Product[]> {
  const { data, error } = await supabase.from('shop_products').select('*, variants:shop_variants(*)')
    .eq('school_id', schoolId).order('sort').order('name').limit(500)
  if (error) throw error
  return (data as unknown as Product[]).map((p) => ({ ...p, variants: [...p.variants].sort((a, b) => a.sort - b.sort || a.label.localeCompare(b.label, 'es', { numeric: true })) }))
}

const orderSelect = '*, items:shop_order_items(id, name, variant_label, unit_price, qty), payment:payments(id, amount, paid_amount, status, kind, paid_at, method), student:students(id, full_name)'

export async function listOrders(filter: { schoolId?: string; studentIds?: string[] }): Promise<OrderRow[]> {
  let q = supabase.from('shop_orders').select(orderSelect).order('created_at', { ascending: false }).limit(500)
  if (filter.schoolId) q = q.eq('school_id', filter.schoolId)
  if (filter.studentIds) q = q.in('student_id', filter.studentIds.length ? filter.studentIds : ['00000000-0000-0000-0000-000000000000'])
  const { data, error } = await q
  if (error) throw error
  return data as unknown as OrderRow[]
}

/** Places an order (student or staff); returns the new payment, ready to pay. */
export async function placeOrder(studentId: string, cart: Cart): Promise<{ orderId: string; paymentId: string }> {
  const { data, error } = await supabase.rpc('shop_place_order', { p_student_id: studentId, p_items: toItems(cart) })
  if (error) {
    const m = error.message
    if (m.includes('out of stock')) throw new Error('No queda stock suficiente de un producto. Revisa las cantidades.')
    if (m.includes('product not available')) throw new Error('Un producto ya no está disponible. Quítalo e intenta de nuevo.')
    if (m.includes('too many open orders')) throw new Error('Tienes 5 pedidos sin pagar. Paga o cancela alguno antes de pedir otro.')
    if (m.includes('rate limited')) throw new Error('Demasiados pedidos seguidos. Espera un rato e intenta de nuevo.')
    if (m.includes('invalid quantity')) throw new Error('Cada producto admite entre 1 y 20 unidades.')
    if (m.includes('order too large')) throw new Error('El pedido es demasiado grande.')
    throw new Error('No se pudo hacer el pedido. Intenta de nuevo.')
  }
  const row = (data as { order_id: string; payment_id: string }[])[0]
  return { orderId: row.order_id, paymentId: row.payment_id }
}

export async function cancelOrder(orderId: string): Promise<void> {
  const { error } = await supabase.rpc('shop_cancel_order', { p_order_id: orderId })
  if (!error) return
  const m = error.message
  if (m.includes('order has payments')) throw new Error('Este pedido ya tiene pagos. Para cancelarlo, primero reembolsa el pago (Contabilidad → Pagos).')
  if (m.includes('payment in review')) throw new Error('Hay un pago de este pedido en revisión. Espera a que la escuela lo revise.')
  if (m.includes('already delivered')) throw new Error('Este pedido ya fue entregado. Habla con tu escuela.')
  if (m.includes('already cancelled')) throw new Error('Este pedido ya estaba cancelado.')
  throw new Error('No se pudo cancelar el pedido. Intenta de nuevo.')
}

export async function setDelivered(orderId: string, delivered: boolean): Promise<void> {
  const { error } = await supabase.rpc('shop_set_delivered', { p_order_id: orderId, p_delivered: delivered })
  if (error) throw new Error(error.message.includes('cancelled') ? 'El pedido está cancelado.' : 'No se pudo marcar la entrega. Intenta de nuevo.')
}

/** Adds units; with a cost, registers the purchase as an expense (Mercadería). */
export async function restock(variantId: string, qty: number, cost: number | null, paid: boolean): Promise<void> {
  const { error } = await supabase.rpc('shop_restock', { p_variant_id: variantId, p_qty: qty, p_cost: cost ?? undefined, p_paid: paid })
  if (!error) return
  if (error.message.includes('no stock control')) throw new Error('Esta variante no lleva control de stock.')
  if (error.message.includes('invalid quantity')) throw new Error('Escribe entre 1 y 10.000 unidades.')
  if (error.message.includes('invalid cost')) throw new Error('Revisa el costo total.')
  throw new Error('No se pudo reponer el stock. Intenta de nuevo.')
}

// Catalog edits (admins; RLS) --------------------------------------------------------------------------------------
export type VariantInput = { id?: string; label: string; stock: number | null; active: boolean }
export type ProductInput = { name: string; description: string | null; price: number; active: boolean; variants: VariantInput[] }

/** Creates or updates a product and its variants. Variants removed from the list are deleted (past orders keep their snapshot). */
export async function saveProduct(schoolId: string, id: string | null, input: ProductInput): Promise<string> {
  const fields = { name: input.name.trim(), description: input.description?.trim() || null, price: input.price, active: input.active }
  let productId = id
  if (productId) {
    const { error } = await supabase.from('shop_products').update(fields).eq('id', productId)
    if (error) throw new Error('No se pudo guardar el producto.')
  } else {
    const { data, error } = await supabase.from('shop_products').insert({ ...fields, school_id: schoolId }).select('id').single()
    if (error) throw new Error('No se pudo crear el producto.')
    productId = data.id
  }
  const { data: current, error: e1 } = await supabase.from('shop_variants').select('id').eq('product_id', productId)
  if (e1) throw new Error('No se pudo guardar las variantes.')
  const keep = new Set(input.variants.map((v) => v.id).filter(Boolean))
  const gone = (current ?? []).map((v) => v.id).filter((v) => !keep.has(v))
  if (gone.length) {
    const { error } = await supabase.from('shop_variants').delete().in('id', gone)
    if (error) throw new Error('No se pudo quitar una variante.')
  }
  for (const [i, v] of input.variants.entries()) {
    const row = { label: v.label.trim(), stock: v.stock, active: v.active, sort: i }
    const { error } = v.id
      ? await supabase.from('shop_variants').update(row).eq('id', v.id)
      : await supabase.from('shop_variants').insert({ ...row, product_id: productId, school_id: schoolId })
    if (error) throw new Error(error.message.includes('duplicate') ? 'Dos variantes tienen el mismo nombre.' : 'No se pudo guardar una variante.')
  }
  return productId!
}

export async function setProductPhoto(productId: string, path: string | null): Promise<void> {
  const { error } = await supabase.from('shop_products').update({ photo_path: path }).eq('id', productId)
  if (error) throw new Error('No se pudo guardar la foto.')
}

export async function deleteProduct(productId: string): Promise<void> {
  const { error } = await supabase.from('shop_products').delete().eq('id', productId)
  if (error) throw new Error('No se pudo eliminar el producto.')
}

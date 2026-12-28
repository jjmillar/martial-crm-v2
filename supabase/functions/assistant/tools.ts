// Asistente: runs each tool with the CALLER's Supabase client, so RLS decides what the person can see
// (odd/tasks/asistente.md S2). Queries select only whitelisted columns; shaping lives in lib.ts.
import type { SupabaseClient } from 'jsr:@supabase/supabase-js@2'
import {
  type Link, type Role, type Shaped, parsePeriod, routesFor, santiagoDate, shapeAttendance, shapeFinance, shapeInactive,
  shapeMyAttendance, shapeMyStatus, shapePayments, shapeSchedule, shapeStudents,
} from './lib.ts'

export type Ctx = { db: SupabaseClient; role: Role; schoolId: string; studentId: string | null; today: string }
export type ToolOut = { shaped?: Shaped; link?: Link; data?: unknown }

/** A friendly error the model can relay (never raw DB errors). */
export class ToolError extends Error {}

const like = (s: string) => `%${s.replace(/[\\%_]/g, (c) => `\\${c}`)}%`
const dayBefore = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) - 86_400_000).toISOString().slice(0, 10)
const dayAfter = (d: string) => new Date(Date.parse(`${d}T00:00:00Z`) + 2 * 86_400_000).toISOString().slice(0, 10)
function period(input: Record<string, unknown>, today: string) {
  const p = parsePeriod(input, today)
  if ('error' in p) throw new ToolError(p.error)
  return p
}
async function rows<T>(q: PromiseLike<{ data: unknown; error: { message: string } | null }>): Promise<T[]> {
  const { data, error } = await q
  if (error) { console.error('assistant tool query', error.message); throw new ToolError('No se pudieron leer esos datos.') }
  return (data ?? []) as T[]
}

/** Payments and approved parts needed to compute "recaudado" between two days (same rule as Contabilidad). */
async function money(ctx: Ctx, from: string, to: string) {
  const since = `${dayBefore(from)}T00:00:00Z`, until = `${dayAfter(to)}T00:00:00Z` // Santiago is behind UTC: filter exactly later
  const parts = await rows<{ payment_id: string; amount: number; status: string; decided_at: string | null }>(
    ctx.db.from('payment_submissions').select('payment_id, amount, status, decided_at').eq('school_id', ctx.schoolId)
      .eq('status', 'aprobada').gte('decided_at', since).lt('decided_at', until).limit(5000))
  const paid = await rows<{ id: string; amount: number; paid_amount: number; status: string; paid_at: string | null; kind: string }>(
    ctx.db.from('payments').select('id, amount, paid_amount, status, paid_at, kind').eq('school_id', ctx.schoolId)
      .eq('status', 'pagado').gte('paid_at', since).lt('paid_at', until).limit(5000))
  const have = new Set(paid.map((p) => p.id))
  const missing = [...new Set(parts.map((s) => s.payment_id))].filter((id) => !have.has(id))
  const more = missing.length
    ? await rows<typeof paid[number]>(ctx.db.from('payments').select('id, amount, paid_amount, status, paid_at, kind').in('id', missing.slice(0, 1000)))
    : []
  return { pays: [...paid, ...more], parts }
}

const STUDENT_COLS = 'id, full_name, belt, active, enrollment_date'
type Run = (ctx: Ctx, input: Record<string, unknown>) => Promise<ToolOut>

const RUN: Record<string, Run> = {
  async resumen_escuela(ctx) {
    const month = `${ctx.today.slice(0, 7)}-01`
    const students = await rows<{ id: string; active: boolean; enrollment_date: string }>(
      ctx.db.from('students').select('id, active, enrollment_date').eq('school_id', ctx.schoolId).limit(10000))
    const pending = await rows<{ amount: number; paid_amount: number; status: string; due_date: string | null }>(
      ctx.db.from('payments').select('amount, paid_amount, status, due_date').eq('school_id', ctx.schoolId).eq('status', 'pendiente').limit(10000))
    const { pays, parts } = await money(ctx, month, ctx.today)
    const fin = shapeFinance(month, ctx.today, pays, parts, [])
    const owed = pending.reduce((a, p) => a + Math.max(0, p.amount - (p.paid_amount ?? 0)), 0)
    const overdue = pending.filter((p) => p.due_date && p.due_date < ctx.today)
    const data = {
      alumnos_activos: students.filter((s) => s.active).length,
      alumnos_nuevos_del_mes: students.filter((s) => s.enrollment_date >= month).length,
      recaudado_del_mes: (fin.data as { ingresos: number }).ingresos,
      por_cobrar: owed, pagos_por_cobrar: pending.length,
      vencidos: overdue.length, monto_vencido: overdue.reduce((a, p) => a + Math.max(0, p.amount - (p.paid_amount ?? 0)), 0),
    }
    const clp = (n: number) => `$${new Intl.NumberFormat('es-CL').format(n)}`
    return {
      shaped: {
        data,
        table: {
          title: 'Resumen de hoy', columns: ['Indicador', 'Valor'],
          rows: [
            ['Alumnos activos', data.alumnos_activos], ['Alumnos nuevos este mes', data.alumnos_nuevos_del_mes],
            ['Recaudado este mes', clp(data.recaudado_del_mes)], [`Por cobrar (${data.pagos_por_cobrar} pagos)`, clp(data.por_cobrar)],
            [`Vencidos (${data.vencidos} pagos)`, clp(data.monto_vencido)],
          ],
        },
      },
    }
  },

  async buscar_alumnos(ctx, input) {
    const contact = input.con_contacto === true
    let q = ctx.db.from('students').select(contact ? `${STUDENT_COLS}, email, phone` : STUDENT_COLS).eq('school_id', ctx.schoolId)
    const estado = (input.estado as string) ?? 'activos'
    if (estado !== 'todos') q = q.eq('active', estado === 'activos')
    if (typeof input.texto === 'string' && input.texto.trim()) q = q.ilike('full_name', like(input.texto.trim()))
    const list = await rows<{ id: string; full_name: string | null; belt: string | null; active: boolean; enrollment_date: string; email?: string | null; phone?: string | null }>(q.order('full_name').limit(500))
    return { shaped: shapeStudents(list, contact) }
  },

  async pagos(ctx, input) {
    const estado = (input.estado as string) ?? 'pendiente'
    const cols = 'concept, amount, paid_amount, status, due_date, paid_at, kind, student:students!inner(full_name)'
    let q = ctx.db.from('payments').select(cols).eq('school_id', ctx.schoolId)
    let range: { from: string; to: string } | null = null
    if (estado === 'pendiente' || estado === 'vencido') q = q.eq('status', 'pendiente')
    else {
      range = period(input, ctx.today)
      q = estado === 'pagado'
        ? q.eq('status', 'pagado').gte('paid_at', `${dayBefore(range.from)}T00:00:00Z`).lt('paid_at', `${dayAfter(range.to)}T00:00:00Z`)
        : q.gte('created_at', `${dayBefore(range.from)}T00:00:00Z`).lt('created_at', `${dayAfter(range.to)}T00:00:00Z`)
    }
    if (typeof input.alumno === 'string' && input.alumno.trim()) q = q.ilike('student.full_name', like(input.alumno.trim()))
    type P = Parameters<typeof shapePayments>[0][number] & { created_at?: string }
    let list = await rows<P>(q.order('due_date', { ascending: true, nullsFirst: false }).limit(1000))
    if (range && estado === 'pagado') list = list.filter((p) => p.paid_at && santiagoDate(p.paid_at) >= range!.from && santiagoDate(p.paid_at) <= range!.to)
    return { shaped: shapePayments(list, estado, ctx.today) }
  },

  async asistencia(ctx, input) {
    const { from, to } = period(input, ctx.today)
    const list = await rows<{ date: string; student: { full_name: string | null } | null; class: { name: string | null } | null }>(
      ctx.db.from('attendance').select('date, student:students(full_name), class:classes(name)').eq('school_id', ctx.schoolId)
        .not('confirmed_at', 'is', null).gte('date', from).lte('date', to).limit(20000))
    return { shaped: shapeAttendance(list, input.agrupar === 'clase' ? 'clase' : 'alumno', from, to) }
  },

  async alumnos_sin_venir(ctx, input) {
    const days = (input.dias as number) ?? 21
    const students = await rows<{ id: string; full_name: string | null; active: boolean }>(
      ctx.db.from('students').select('id, full_name, active').eq('school_id', ctx.schoolId).eq('active', true).limit(5000))
    const since = new Date(Date.parse(`${ctx.today}T00:00:00Z`) - 365 * 86_400_000).toISOString().slice(0, 10)
    const att = await rows<{ student_id: string; date: string }>(
      ctx.db.from('attendance').select('student_id, date').eq('school_id', ctx.schoolId).not('confirmed_at', 'is', null)
        .gte('date', since).order('date', { ascending: false }).limit(50000))
    const last: Record<string, string> = {}
    for (const a of att) if (!last[a.student_id]) last[a.student_id] = a.date
    return { shaped: shapeInactive(students, last, days, ctx.today) }
  },

  async finanzas(ctx, input) {
    const { from, to } = period(input, ctx.today)
    const { pays, parts } = await money(ctx, from, to)
    const expenses = await rows<{ amount: number; category: string; status: string; date: string }>(
      ctx.db.from('expenses').select('amount, category, status, date').eq('school_id', ctx.schoolId).gte('date', from).lte('date', to).limit(10000))
    return { shaped: shapeFinance(from, to, pays, parts, expenses) }
  },

  async horario(ctx) {
    const list = await rows<{ weekday: number; start_time: string; end_time: string; class: { name: string | null; active: boolean } | null }>(
      ctx.db.from('class_schedules').select('weekday, start_time, end_time, class:classes(name, active)').eq('school_id', ctx.schoolId).limit(500))
    return { shaped: shapeSchedule(list) }
  },

  async ir_a(ctx, input) {
    const link = routesFor(ctx.role).find((r) => r.path === input.ruta)
    if (!link) throw new ToolError('Ese menú no está disponible.')
    return { link, data: { ok: true, boton: `Llévame a ${link.label}` } }
  },

  async mi_estado(ctx) {
    const sid = needStudent(ctx)
    const month = `${ctx.today.slice(0, 7)}-01`
    const enr = await rows<{ status: string; ends_at: string | null; plan: { name: string } | null }>(
      ctx.db.from('enrollments').select('status, ends_at, plan:plans(name)').eq('student_id', sid).neq('status', 'cancelada').order('start_date', { ascending: false }).limit(5))
    const pend = await rows<{ concept: string; amount: number; paid_amount: number; due_date: string | null }>(
      ctx.db.from('payments').select('concept, amount, paid_amount, due_date').eq('student_id', sid).eq('status', 'pendiente').order('due_date').limit(50))
    const att = await rows<{ date: string; confirmed_at: string | null }>(
      ctx.db.from('attendance').select('date, confirmed_at').eq('student_id', sid).gte('date', month).lte('date', ctx.today).limit(200))
    return { shaped: shapeMyStatus(enr, pend, att, ctx.today) }
  },

  async mis_pagos(ctx, input) {
    const sid = needStudent(ctx)
    const estado = (input.estado as string) ?? 'pendiente'
    let q = ctx.db.from('payments').select('concept, amount, paid_amount, status, due_date, paid_at, kind, student:students(full_name)').eq('student_id', sid)
    if (estado !== 'todos') q = q.eq('status', estado)
    const list = await rows<Parameters<typeof shapePayments>[0][number]>(q.order('due_date', { ascending: false, nullsFirst: false }).limit(200))
    return { shaped: shapePayments(list, estado, ctx.today) }
  },

  async mi_asistencia(ctx, input) {
    const sid = needStudent(ctx)
    const { from, to } = period(input, ctx.today)
    const list = await rows<{ date: string; confirmed_at: string | null; class: { name: string | null } | null }>(
      ctx.db.from('attendance').select('date, confirmed_at, class:classes(name)').eq('student_id', sid).gte('date', from).lte('date', to).order('date', { ascending: false }).limit(500))
    return { shaped: shapeMyAttendance(list, from, to) }
  },
}

function needStudent(ctx: Ctx): string {
  if (!ctx.studentId) throw new ToolError('No encontré tu ficha de alumno en esta escuela.')
  return ctx.studentId
}

export async function runTool(ctx: Ctx, name: string, input: Record<string, unknown>): Promise<ToolOut> {
  const run = RUN[name]
  if (!run) throw new ToolError(`Herramienta no disponible: ${name}`)
  return await run(ctx, input)
}

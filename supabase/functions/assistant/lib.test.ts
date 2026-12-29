import { describe, expect, it } from 'vitest'
import { collectedIn } from '../../../src/modules/pagar/parts'
import { FAQS, TUTORIALS } from '../../../src/modules/ayuda/content'
import {
  MODEL, collectedBetween, parsePeriod, routesFor, shapeFinance, shapeInactive, shapePayments,
  shapeMyAttendance, shapeMyStatus, shapeStudents, systemPrompt, toolsFor, validateInput,
} from './lib'
import { KNOWLEDGE } from './knowledge'
import { buildKnowledge } from './build-knowledge'

const TODAY = '2026-12-23'

describe('model and tools per role', () => {
  it('uses Claude Haiku 5.5', () => expect(MODEL).toBe('claude-haiku-5-5'))

  it('a student only gets their own tools', () => {
    expect(toolsFor('alumno').map((t) => t.name)).toEqual(['horario', 'ir_a', 'mi_asistencia', 'mi_estado', 'mis_pagos'])
  })
  it('a teacher (user) does not get money tools', () => {
    const names = toolsFor('user').map((t) => t.name)
    expect(names).toEqual(['alumnos_sin_venir', 'asistencia', 'buscar_alumnos', 'horario', 'ir_a'])
  })
  it('admins and owners get every staff tool, in a stable order (prompt cache)', () => {
    const names = toolsFor('admin').map((t) => t.name)
    expect(names).toEqual(['alumnos_sin_venir', 'asistencia', 'buscar_alumnos', 'finanzas', 'horario', 'ir_a', 'pagos', 'resumen_escuela'])
    expect(toolsFor('ceo').map((t) => t.name)).toEqual(names)
    expect(JSON.stringify(toolsFor('admin'))).toBe(JSON.stringify(toolsFor('admin')))
  })
  it('the "ir_a" tool only lists routes the role can open', () => {
    const ir = toolsFor('alumno').find((t) => t.name === 'ir_a')!
    const enumRoutes = (ir.input_schema.properties as Record<string, { enum: string[] }>).ruta.enum
    expect(enumRoutes).toEqual(routesFor('alumno').map((r) => r.path))
    expect(enumRoutes).not.toContain('/app/contabilidad')
    expect(routesFor('admin').map((r) => r.path)).toContain('/app/contabilidad')
    expect(routesFor('user').map((r) => r.path)).toContain('/app/herramientas')
    expect(routesFor('alumno').map((r) => r.path)).not.toContain('/app/herramientas')
  })
})

describe('validateInput', () => {
  it('rejects tools the role does not have', () => {
    expect(validateInput('alumno', 'pagos', {})).toEqual({ ok: false, error: expect.stringMatching(/no disponible/) })
  })
  it('rejects unknown fields and bad values', () => {
    expect(validateInput('admin', 'pagos', { estado: 'robado' }).ok).toBe(false)
    expect(validateInput('admin', 'pagos', { sql: 'drop table' }).ok).toBe(false)
    expect(validateInput('admin', 'buscar_alumnos', { texto: 'x'.repeat(81) }).ok).toBe(false)
    expect(validateInput('admin', 'alumnos_sin_venir', { dias: 2 }).ok).toBe(false)
    expect(validateInput('admin', 'ir_a', { ruta: 'https://evil.example' }).ok).toBe(false)
  })
  it('accepts good input and fills defaults', () => {
    expect(validateInput('admin', 'pagos', { estado: 'vencido' })).toEqual({ ok: true, value: { estado: 'vencido' } })
    expect(validateInput('admin', 'alumnos_sin_venir', {})).toEqual({ ok: true, value: { dias: 21 } })
    expect(validateInput('user', 'buscar_alumnos', { con_contacto: true })).toEqual({ ok: true, value: { con_contacto: true } })
  })
})

describe('parsePeriod', () => {
  it('defaults to this month so far', () => expect(parsePeriod({}, TODAY)).toEqual({ from: '2026-12-01', to: '2026-12-23' }))
  it('takes months and days', () => {
    expect(parsePeriod({ desde: '2026-11' }, TODAY)).toEqual({ from: '2026-11-01', to: '2026-11-30' })
    expect(parsePeriod({ desde: '2026-02', hasta: '2026-03' }, TODAY)).toEqual({ from: '2026-02-01', to: '2026-03-31' })
    expect(parsePeriod({ desde: '2026-10-05', hasta: '2026-10-20' }, TODAY)).toEqual({ from: '2026-10-05', to: '2026-10-20' })
  })
  it('refuses reversed, too long or malformed periods', () => {
    expect(parsePeriod({ desde: '2026-10-20', hasta: '2026-10-01' }, TODAY)).toEqual({ error: expect.any(String) })
    expect(parsePeriod({ desde: '2024-01-01', hasta: '2026-01-01' }, TODAY)).toEqual({ error: expect.any(String) })
    expect(parsePeriod({ desde: 'ayer' }, TODAY)).toEqual({ error: expect.any(String) })
  })
})

const pays = [
  { id: 'p1', amount: 30000, paid_amount: 10000, status: 'pagado', paid_at: '2026-12-05T15:00:00Z' },
  { id: 'p2', amount: 20000, paid_amount: 20000, status: 'pagado', paid_at: '2026-12-10T15:00:00Z' },
  { id: 'p3', amount: 25000, paid_amount: 0, status: 'reembolsado', paid_at: '2026-12-11T15:00:00Z' },
  { id: 'p4', amount: 40000, paid_amount: 15000, status: 'pendiente', paid_at: null },
]
const parts = [
  { payment_id: 'p1', amount: 10000, status: 'aprobada', decided_at: '2026-11-28T15:00:00Z' },
  { payment_id: 'p2', amount: 20000, status: 'aprobada', decided_at: '2026-12-09T15:00:00Z' },
  { payment_id: 'p4', amount: 15000, status: 'aprobada', decided_at: '2026-12-01T02:00:00Z' }, // still Nov 30 in Santiago
]

describe('money matches Contabilidad', () => {
  it('collectedBetween over a month equals the app\'s "Recaudado"', () => {
    for (const m of ['2026-11', '2026-12']) {
      const p = parsePeriod({ desde: m }, TODAY) as { from: string; to: string }
      expect(collectedBetween(p.from, p.to, pays, parts)).toEqual(collectedIn(m, pays, parts))
    }
  })
  it('finanzas: income, expenses by category and the result', () => {
    const r = shapeFinance('2026-12-01', '2026-12-31', pays, parts, [
      { amount: 12000, category: 'arriendo', status: 'pagado', date: '2026-12-02' },
      { amount: 3000, category: 'arriendo', status: 'pagado', date: '2026-12-15' },
      { amount: 9999, category: 'sueldo', status: 'anulado', date: '2026-12-15' },
      { amount: 5000, category: 'sueldo', status: 'pendiente', date: '2026-12-20' },
    ])
    expect(r.data).toMatchObject({ ingresos: 40000, egresos_pagados: 15000, egresos_pendientes: 5000, resultado: 25000 })
    expect(r.table.rows).toContainEqual(['Egreso · Arriendo', '$15.000'])
  })
})

describe('shaping never leaks private data', () => {
  const students = [
    { id: 's1', full_name: 'Camila Rojas', belt: 'azul', active: true, enrollment_date: '2026-03-01', email: 'c@x.cl', phone: '+569', rut: '11.111.111-1', address: 'Calle 1', medical_notes: 'asma' },
    { id: 's2', full_name: 'Diego Soto', belt: null, active: true, enrollment_date: '2026-11-15', email: null, phone: null, rut: null, address: null, medical_notes: null },
  ]
  it('students without contact details unless asked, never RUT/address/medical notes', () => {
    const plain = JSON.stringify(shapeStudents(students, false))
    expect(plain).toContain('Camila Rojas')
    expect(plain).not.toMatch(/c@x\.cl|\+569|11\.111|Calle 1|asma/)
    const contact = JSON.stringify(shapeStudents(students, true))
    expect(contact).toContain('c@x.cl')
    expect(contact).not.toMatch(/11\.111|Calle 1|asma/)
  })
  it('payments: balance, overdue and the table', () => {
    const r = shapePayments([
      { concept: 'Mensualidad', amount: 30000, paid_amount: 10000, status: 'pendiente', due_date: '2026-12-10', paid_at: null, kind: 'plan', student: { full_name: 'Camila Rojas', rut: '1-9' } },
      { concept: 'Gi', amount: 45000, paid_amount: 0, status: 'pendiente', due_date: '2026-12-30', paid_at: null, kind: 'tienda', student: { full_name: 'Diego Soto' } },
      { concept: 'Mensualidad', amount: 30000, paid_amount: 30000, status: 'pagado', due_date: '2026-12-01', paid_at: '2026-12-02T12:00:00Z', kind: 'plan', student: { full_name: 'Diego Soto' } },
    ], 'vencido', TODAY)
    expect(r.data).toMatchObject({ cantidad: 1, saldo_total: 20000 })
    expect(r.table.rows).toEqual([['Camila Rojas', 'Mensualidad', '$20.000', '10-12-2026', 'Vencido']])
    expect(JSON.stringify(r)).not.toContain('1-9')
  })
  it('the model gets at most 50 rows; the table keeps them all', () => {
    const many = Array.from({ length: 120 }, (_, i) => ({ id: `s${i}`, full_name: `Alumno ${i}`, belt: null, active: true, enrollment_date: '2026-01-01', email: null, phone: null }))
    const r = shapeStudents(many, false)
    expect(r.table.rows).toHaveLength(120)
    expect((r.data as { alumnos: unknown[]; total: number }).alumnos).toHaveLength(50)
    expect((r.data as { total: number }).total).toBe(120)
  })
  it('inactive: no attendance in N days (or never)', () => {
    const r = shapeInactive(students, { s1: '2026-12-20' }, 21, TODAY)
    expect(r.table.rows).toEqual([['Diego Soto', 'Nunca', '—']])
  })
})

describe('system prompt', () => {
  it('is stable per role (cacheable: no date, no school name)', () => {
    expect(systemPrompt('admin')).toBe(systemPrompt('admin'))
    expect(systemPrompt('admin')).not.toMatch(/2026-12-23/)
  })
  it('carries the help content for the audience', () => {
    expect(systemPrompt('admin')).toContain('¿Qué diferencia hay entre Administrador y Usuario?')
    expect(systemPrompt('alumno')).toContain('Apoderados')
    expect(systemPrompt('alumno')).not.toContain('¿Qué diferencia hay entre Administrador y Usuario?')
  })
  it('the generated knowledge file is in sync with Ajustes → Ayuda (run npm run assistant:knowledge)', () => {
    expect(KNOWLEDGE).toEqual(buildKnowledge(TUTORIALS, FAQS))
  })
})

describe('student tools', () => {
  it('mi_estado: plan, what is owed and this month\'s attendance', () => {
    const r = shapeMyStatus(
      [{ status: 'activa', ends_at: '2027-01-15', plan: { name: 'Mensual BJJ' } }],
      [{ concept: 'Mensualidad enero', amount: 30000, paid_amount: 5000, due_date: '2026-12-20' }],
      [{ date: '2026-12-02', confirmed_at: 'x' }, { date: '2026-12-09', confirmed_at: 'x' }, { date: '2026-12-22', confirmed_at: null }],
      TODAY,
    )
    expect(r.data).toMatchObject({ plan: 'Mensual BJJ', debes: 25000, pagos_por_pagar: 1, vencidos: 1, asistencias_del_mes: 2, por_aprobar: 1 })
    expect(r.table.rows).toContainEqual(['Debes', '$25.000'])
  })
  it('mi_asistencia: each class with its state', () => {
    const r = shapeMyAttendance([{ date: '2026-12-22', confirmed_at: null, class: { name: 'BJJ' } }, { date: '2026-12-02', confirmed_at: 'x', class: { name: 'Muay Thai' } }], '2026-12-01', TODAY)
    expect(r.table.rows).toEqual([['22-12-2026', 'BJJ', 'Por aprobar'], ['02-12-2026', 'Muay Thai', 'Aprobada']])
    expect(r.data).toMatchObject({ aprobadas: 1, por_aprobar: 1 })
  })
})

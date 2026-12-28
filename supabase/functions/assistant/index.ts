/**
 * Edge Function: assistant (odd/tasks/asistente.md).
 * POST { school_id, message, thread_id?, student_id? } → { thread_id, reply: { text, tables, links } }
 * - Verifies the session; works out the caller's role in the school (admin/owner, user, or student/guardian).
 * - Runs Claude Haiku 5.5 with read-only tools executed through the CALLER's client (RLS applies).
 * - The conversation (raw API content, append-only) is stored in assistant_threads with the service role.
 * Env: ANTHROPIC_API_KEY (secret), SUPABASE_URL, SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
 */
import Anthropic from 'npm:@anthropic-ai/sdk@1.25.0'
import { createClient } from 'jsr:@supabase/supabase-js@2'
import { serveWithCors } from '../_shared/cors.ts'
import { type Link, MODEL, type Role, type Table, systemPrompt, todayIso, toolsFor, turnContext, validateInput } from './lib.ts'
import { type Ctx, runTool, ToolError } from './tools.ts'

const json = (data: unknown, status = 200) => new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_MESSAGE = 2000
const MAX_ROUNDS = 6 // tool rounds per question
const MAX_TURNS = 30 // questions per conversation, then "Nueva conversación"

serveWithCors(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)
  const key = Deno.env.get('ANTHROPIC_API_KEY')
  if (!key) return json({ error: 'El asistente todavía no está configurado.' }, 503)

  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null
  const message = typeof body?.message === 'string' ? body.message.trim() : ''
  const schoolId = typeof body?.school_id === 'string' && UUID.test(body.school_id) ? body.school_id : ''
  const threadId = typeof body?.thread_id === 'string' && UUID.test(body.thread_id) ? body.thread_id : null
  const askedStudent = typeof body?.student_id === 'string' && UUID.test(body.student_id) ? body.student_id : null
  if (!message || message.length > MAX_MESSAGE) return json({ error: `Escribe una pregunta de hasta ${MAX_MESSAGE} caracteres.` }, 400)
  if (!schoolId) return json({ error: 'Falta la escuela.' }, 400)

  const url = Deno.env.get('SUPABASE_URL')!, anon = Deno.env.get('SUPABASE_ANON_KEY')!, service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!
  const caller = createClient(url, anon, { global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } }, auth: { persistSession: false } })
  const { data: u } = await caller.auth.getUser()
  if (!u?.user) return json({ error: 'No autenticado' }, 401)
  const admin = createClient(url, service, { auth: { persistSession: false } })

  // Role in this school, from the DB (never from the request).
  const { data: school } = await caller.from('schools').select('name').eq('id', schoolId).maybeSingle()
  let role: Role | null = null
  let studentId: string | null = null
  const isAdmin = await caller.rpc('has_school_role', { p_school_id: schoolId, p_roles: ['admin'] })
  if (isAdmin.data === true) role = 'admin'
  else if ((await caller.rpc('has_school_role', { p_school_id: schoolId, p_roles: ['admin', 'user'] })).data === true) role = 'user'
  else {
    // A student (own record) or a guardian viewing a child: the record must belong to the caller.
    const own = await caller.from('students').select('id').eq('school_id', schoolId).eq('user_id', u.user.id).eq('active', true).limit(1)
    const ownId = own.data?.[0]?.id as string | undefined
    if (askedStudent && askedStudent !== ownId) {
      const ward = await caller.from('student_guardians').select('student_id').eq('guardian_id', u.user.id).eq('student_id', askedStudent).eq('school_id', schoolId).maybeSingle()
      if (ward.data) studentId = askedStudent
    } else if (ownId) studentId = ownId
    if (studentId) role = 'alumno'
  }
  if (!role || !school) return json({ error: 'No tienes acceso a esta escuela.' }, 403)

  // Limits: 30 questions per hour per person, 400 per day per school.
  const perUser = await admin.rpc('rate_limit_hit', { p_bucket: 'assistant_user', p_key: u.user.id, p_max: 30, p_window_seconds: 3600 })
  const perSchool = await admin.rpc('rate_limit_hit', { p_bucket: 'assistant_school', p_key: schoolId, p_max: 400, p_window_seconds: 86400 })
  if (perUser.data === false || perSchool.data === false) return json({ error: 'Llegaste al límite de preguntas por ahora. Intenta más tarde.' }, 429)

  // The conversation: only the caller's own, only for this school.
  let messages: Anthropic.MessageParam[] = []
  let thread: { id: string; input_tokens: number; output_tokens: number } | null = null
  if (threadId) {
    const { data } = await admin.from('assistant_threads').select('id, user_id, school_id, messages, input_tokens, output_tokens').eq('id', threadId).maybeSingle()
    if (data && data.user_id === u.user.id && data.school_id === schoolId) {
      messages = data.messages as Anthropic.MessageParam[]
      thread = { id: data.id, input_tokens: data.input_tokens, output_tokens: data.output_tokens }
    }
  }
  const turns = messages.filter((m) => m.role === 'user' && typeof m.content === 'string').length
  if (turns >= MAX_TURNS) return json({ error: 'Esta conversación ya es muy larga: empieza una nueva.', reset: true }, 409)

  const today = todayIso()
  messages.push({ role: 'user', content: `${turnContext(today, school.name, null)}\n\n${message}` })
  const ctx: Ctx = { db: caller, role, schoolId, studentId, today }
  const tools = toolsFor(role) as Anthropic.Tool[]
  const system: Anthropic.TextBlockParam[] = [{ type: 'text', text: systemPrompt(role) }]
  const client = new Anthropic({ apiKey: key })

  const tables: Table[] = []
  const links: Link[] = []
  let text = ''
  let usageIn = 0, usageOut = 0
  try {
    for (let round = 0; ; round++) {
      const res = await client.messages.create({
        model: MODEL,
        max_tokens: 8000,
        cache_control: { type: 'ephemeral' },
        output_config: { effort: 'low' },
        system,
        tools,
        messages,
      })
      usageIn += res.usage.input_tokens + (res.usage.cache_read_input_tokens ?? 0) + (res.usage.cache_creation_input_tokens ?? 0)
      usageOut += res.usage.output_tokens
      messages.push({ role: 'assistant', content: res.content })
      const said = res.content.filter((b): b is Anthropic.TextBlock => b.type === 'text').map((b) => b.text).join('\n').trim()
      if (said) text = text ? `${text}\n\n${said}` : said

      if (res.stop_reason === 'refusal') { text = 'No puedo ayudarte con eso. Pregúntame sobre tu escuela o sobre cómo usar Código Marcial.'; break }
      if (res.stop_reason === 'max_tokens') { text = text || 'La respuesta salió demasiado larga. Pide algo más acotado (un mes, un alumno).'; break }
      if (res.stop_reason !== 'tool_use') break
      if (round >= MAX_ROUNDS) { text = text || 'Necesité demasiados pasos para eso. ¿Puedes pedirlo más acotado?'; break }

      const results: Anthropic.ToolResultBlockParam[] = []
      for (const call of res.content.filter((b): b is Anthropic.ToolUseBlock => b.type === 'tool_use')) {
        const v = validateInput(role, call.name, call.input)
        if (!v.ok) { results.push({ type: 'tool_result', tool_use_id: call.id, content: v.error, is_error: true }); continue }
        try {
          const out = await runTool(ctx, call.name, v.value)
          if (out.shaped) tables.push(out.shaped.table)
          if (out.link && !links.some((l) => l.path === out.link!.path)) links.push(out.link)
          const payload = out.shaped ? { datos: out.shaped.data, tabla_mostrada: out.shaped.table.title } : out.data
          results.push({ type: 'tool_result', tool_use_id: call.id, content: JSON.stringify(payload) })
        } catch (e) {
          const msg = e instanceof ToolError ? e.message : 'No se pudieron leer esos datos.'
          if (!(e instanceof ToolError)) console.error('assistant tool', call.name, e)
          results.push({ type: 'tool_result', tool_use_id: call.id, content: msg, is_error: true })
        }
      }
      messages.push({ role: 'user', content: results })
    }
  } catch (e) {
    console.error('assistant model', e instanceof Anthropic.APIError ? `${e.status} ${e.message}` : e)
    if (e instanceof Anthropic.RateLimitError) return json({ error: 'El asistente está con mucha demanda. Intenta en un momento.' }, 429)
    return json({ error: 'El asistente no pudo responder. Intenta de nuevo.' }, 502)
  }

  // Save (append-only history) and usage.
  const saved = thread
    ? await admin.from('assistant_threads').update({ messages, input_tokens: thread.input_tokens + usageIn, output_tokens: thread.output_tokens + usageOut, updated_at: new Date().toISOString() }).eq('id', thread.id).select('id').single()
    : await admin.from('assistant_threads').insert({ user_id: u.user.id, school_id: schoolId, messages, input_tokens: usageIn, output_tokens: usageOut }).select('id').single()
  if (saved.error) console.error('assistant save', saved.error.message)
  if (Math.random() < 0.02) await admin.rpc('assistant_threads_gc')

  return json({ thread_id: saved.data?.id ?? null, reply: { text: text || 'Listo.', tables, links } })
})

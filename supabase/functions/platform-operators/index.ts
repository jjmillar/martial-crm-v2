/**
 * Supabase Edge Function: platform-operators (odd/tasks/operadores.md)
 * The platform owner (root operator, two-step-verified session) invites other admins of the console by email, or
 * removes them. Nothing here is public: the caller's own token must pass public.is_platform_root() in the database
 * before the service role does anything.
 *
 *   { action: 'invite', email, username }  → creates the Auth user (invitation email → /bienvenida) + operator row
 *   { action: 'remove', user_id }          → platform_remove_operator() as the caller, then deletes the Auth user
 *                                             when it has no other role
 */

import { serveWithCors } from '../_shared/cors.ts'
import { createClient } from 'jsr:@supabase/supabase-js@2'

const RESERVED_DOMAIN = '@plataforma.martialcrm.invalid'
const USERNAME = /^[a-z0-9][a-z0-9._-]{3,31}$/
const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'Content-Type': 'application/json' } })
}

serveWithCors(async (req: Request) => {
  if (req.method !== 'POST') return json({ error: 'Método no permitido' }, 405)

  const SUPABASE_URL = Deno.env.get('SUPABASE_URL')
  const SUPABASE_ANON_KEY = Deno.env.get('SUPABASE_ANON_KEY')
  const SUPABASE_SERVICE_ROLE_KEY = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!SUPABASE_URL || !SUPABASE_ANON_KEY || !SUPABASE_SERVICE_ROLE_KEY) {
    console.error('Missing environment variables')
    return json({ error: 'Error inesperado' }, 500)
  }

  type Body = { action?: unknown; email?: unknown; username?: unknown; user_id?: unknown }
  let body: Body
  try { body = (await req.json()) as Body } catch { return json({ error: 'Datos inválidos' }, 400) }

  try {
    // Authorization first, in the database, with the caller's own token (aal2 + root).
    const caller = createClient(SUPABASE_URL, SUPABASE_ANON_KEY, {
      global: { headers: { Authorization: req.headers.get('Authorization') ?? '' } },
      auth: { persistSession: false },
    })
    const { data: userData, error: userError } = await caller.auth.getUser()
    if (userError || !userData?.user) return json({ error: 'No autenticado' }, 401)
    const { data: isRoot, error: rootError } = await caller.rpc('is_platform_root')
    if (rootError || isRoot !== true) return json({ error: 'Solo el dueño de la plataforma puede hacer esto' }, 403)
    const actor = userData.user.id

    const admin = createClient(SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })

    if (body.action === 'invite') {
      const email = typeof body.email === 'string' ? body.email.trim().toLowerCase() : ''
      const username = typeof body.username === 'string' ? body.username.trim().toLowerCase() : ''
      if (!EMAIL.test(email) || email.length > 254 || email.endsWith(RESERVED_DOMAIN)) return json({ error: 'Revisa el correo.' }, 400)
      if (!USERNAME.test(username)) return json({ error: 'El nombre de usuario debe tener 4 a 32 letras minúsculas, números, punto, guion o guion bajo.' }, 400)

      // A dedicated account only: an email that already has an account (customer, staff, student) is refused, so an
      // operator never shares a session with school data.
      const { data: existing, error: findError } = await admin.rpc('find_user_id_by_email', { p_email: email })
      if (findError) { console.error('Lookup error:', findError); return json({ error: 'Error inesperado' }, 500) }
      if (existing) return json({ error: 'Ese correo ya tiene una cuenta en Código Marcial. Usa un correo solo para administrar la plataforma.' }, 409)
      const { data: taken } = await admin.from('platform_operators').select('user_id').eq('username', username).maybeSingle()
      if (taken) return json({ error: 'Ese nombre de usuario ya existe.' }, 409)

      const siteUrl = Deno.env.get('SITE_URL') ?? ''
      const { data: invited, error: inviteError } = await admin.auth.admin.inviteUserByEmail(email, {
        data: { full_name: username },
        ...(siteUrl ? { redirectTo: `${siteUrl}/bienvenida` } : {}),
      })
      if (inviteError || !invited?.user) { console.error('Invite error:', inviteError); return json({ error: 'No se pudo enviar la invitación.' }, 500) }

      const { error: insertError } = await admin.from('platform_operators').insert({ user_id: invited.user.id, username, invited_by: actor })
      if (insertError) {
        console.error('Insert operator error:', insertError)
        await admin.auth.admin.deleteUser(invited.user.id) // no half-made accounts
        return json({ error: insertError.code === '23505' ? 'Ese nombre de usuario ya existe.' : 'No se pudo crear la cuenta.' }, insertError.code === '23505' ? 409 : 500)
      }
      const { error: logError } = await admin.from('platform_operator_events').insert({ actor, action: 'invitado', username, email })
      if (logError) console.error('Audit log error:', logError)
      return json({ ok: true, user_id: invited.user.id })
    }

    if (body.action === 'remove') {
      const target = typeof body.user_id === 'string' && UUID.test(body.user_id) ? body.user_id : ''
      if (!target) return json({ error: 'Datos inválidos' }, 400)
      // The database decides (root, not self, not another root) and logs it, as the caller.
      const { data: out, error: rmError } = await caller.rpc('platform_remove_operator', { p_user: target })
      if (rmError) {
        const msg = /yourself/.test(rmError.message) ? 'No puedes quitarte a ti mismo.'
          : /owner/.test(rmError.message) ? 'No se puede quitar al dueño de la plataforma.'
          : /not an operator/.test(rmError.message) ? 'Esa cuenta ya no es administradora.' : 'No se pudo quitar.'
        return json({ error: msg }, 409)
      }
      const res = out as { username: string; delete_account: boolean }
      if (res?.delete_account) {
        const { error: delError } = await admin.auth.admin.deleteUser(target)
        if (delError) console.error('Delete user error:', delError) // access is already gone: the operator row is deleted
      }
      return json({ ok: true })
    }

    return json({ error: 'Datos inválidos' }, 400)
  } catch (err) {
    console.error('Unexpected error in platform-operators:', err)
    return json({ error: 'Error inesperado' }, 500)
  }
})

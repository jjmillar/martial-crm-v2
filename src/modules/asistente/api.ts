import { supabase } from '../../lib/supabase'
import type { Table } from './text'

export type Link = { label: string; path: string }
export type Reply = { text: string; tables: Table[]; links: Link[] }
export type AskInput = { schoolId: string; studentId: string | null; threadId: string | null; message: string }

/** Calls the `assistant` Edge Function (odd/tasks/asistente.md). It answers with the caller's own permissions. */
export async function ask(input: AskInput): Promise<{ thread_id: string | null; reply: Reply }> {
  const { data, error } = await supabase.functions.invoke<{ thread_id: string | null; reply: Reply }>('assistant', {
    body: { school_id: input.schoolId, student_id: input.studentId, thread_id: input.threadId, message: input.message },
  })
  if (error || !data) {
    const ctx = (error as { context?: Response } | null)?.context
    const body = ctx ? await ctx.json().catch(() => null) : null
    const e = new Error(body?.error ?? 'El asistente no pudo responder. Intenta de nuevo.') as Error & { reset?: boolean }
    e.reset = Boolean(body?.reset)
    throw e
  }
  return data
}

/** "Nueva conversación": the stored conversation is deleted (RLS: only your own). */
export async function forget(threadId: string): Promise<void> {
  await supabase.from('assistant_threads').delete().eq('id', threadId)
}

import { supabase } from '../../lib/supabase'
import type { SignedConsent } from '../../legal/consentModel'
import { storageExt } from './files'

// The school's cloud (migration 20261207000001). Rows are read through RLS (school admins and owner only) and written
// only through the cloud_* RPCs; the files themselves live in the private "nube" bucket and are reached through
// signed URLs that live one minute.

const BUCKET = 'nube'
export type CloudFolder = { id: string; name: string }
export type CloudFile = { id: string; folder_id: string | null; name: string; mime: string; size_bytes: number; created_at: string; path: string }
export type CloudUsage = { used: number; quota: number; files: number }
export type ConsentEntry = { id: string; kind: SignedConsent['kind']; participant_name: string; signer_name: string; signer_relation: SignedConsent['signer_relation']; signed_at: string }

export const nubeKey = (schoolId: string) => ['nube', schoolId] as const

// The database raises short English keys; the person reads what happened and what to do.
function explain(e: { message?: string } | null | undefined, fallback: string): Error {
  const m = (e?.message ?? '').toLowerCase()
  if (m.includes('quota')) return new Error('No queda espacio en la nube de la escuela. Borra archivos que ya no uses.')
  if (m.includes('too large') || m.includes('maximum allowed size') || m.includes('exceeded the maximum')) return new Error('El archivo supera los 5 MB.')
  if (m.includes('type not allowed') || m.includes('mime type')) return new Error('Ese tipo de archivo no se acepta.')
  if (m.includes('folder exists')) return new Error('Ya existe una carpeta con ese nombre.')
  if (m.includes('reserved name')) return new Error('Ese nombre lo usa la nube; elige otro.')
  if (m.includes('too many folders')) return new Error('Llegaste al máximo de 100 carpetas.')
  if (m.includes('invalid name')) return new Error('Escribe un nombre sin barras (/ o \\).')
  if (m.includes('row-level') || m.includes('not allowed') || m.includes('unauthorized')) return new Error('No tienes permiso, o la nube de la escuela está llena.')
  return new Error(fallback)
}

export async function loadNube(schoolId: string) {
  const [folders, files, usage, consents] = await Promise.all([
    supabase.from('cloud_folders').select('id, name').eq('school_id', schoolId).order('name'),
    supabase.from('cloud_files').select('id, folder_id, name, mime, size_bytes, created_at, path').eq('school_id', schoolId).order('created_at', { ascending: false }),
    supabase.rpc('cloud_usage', { p_school: schoolId }),
    supabase.from('consent_signatures').select('id, kind, participant_name, signer_name, signer_relation, signed_at').eq('school_id', schoolId).order('signed_at', { ascending: false }),
  ])
  for (const r of [folders, files, usage, consents]) if (r.error) throw explain(r.error, 'No se pudo cargar la nube.')
  // An empty answer must not take Ajustes down: the section shows its own error instead.
  if (!usage.data) throw new Error('No se pudo cargar la nube.')
  return {
    folders: (folders.data ?? []) as CloudFolder[],
    files: (files.data ?? []) as CloudFile[],
    usage: usage.data as unknown as CloudUsage,
    consents: (consents.data ?? []) as unknown as ConsentEntry[],
  }
}

/** Uploads under a random name, then registers it (the database reads the real size and type). */
export async function uploadFile(schoolId: string, file: File, ext: string, mime: string, folderId: string | null): Promise<void> {
  const path = `${schoolId}/${crypto.randomUUID()}.${storageExt(ext)}`
  const up = await supabase.storage.from(BUCKET).upload(path, file, { contentType: mime, upsert: false, cacheControl: '3600' })
  if (up.error) throw explain(up.error, 'No se pudo subir el archivo.')
  const reg = await supabase.rpc('cloud_register_file', { p_school: schoolId, p_path: path, p_name: file.name.trim().slice(0, 120), p_folder: folderId as string })
  if (reg.error) {
    await supabase.storage.from(BUCKET).remove([path]) // refused (quota, type, size): don't leave it taking space
    throw explain(reg.error, 'No se pudo guardar el archivo.')
  }
}

export async function updateFile(id: string, name: string, folderId: string | null) {
  const { error } = await supabase.rpc('cloud_update_file', { p_id: id, p_name: name, p_folder: folderId as string })
  if (error) throw explain(error, 'No se pudo guardar el cambio.')
}

export async function deleteFile(id: string) {
  const { data, error } = await supabase.rpc('cloud_delete_file', { p_id: id })
  if (error) throw explain(error, 'No se pudo borrar el archivo.')
  if (data) await supabase.storage.from(BUCKET).remove([data as string])
}

export async function saveFolder(schoolId: string, id: string | null, name: string) {
  const { error } = await supabase.rpc('cloud_save_folder', { p_school: schoolId, p_id: id as string, p_name: name })
  if (error) throw explain(error, 'No se pudo guardar la carpeta.')
}

export async function deleteFolder(id: string) {
  const { error } = await supabase.rpc('cloud_delete_folder', { p_id: id })
  if (error) throw explain(error, 'No se pudo borrar la carpeta.')
}

/** A one-minute link: opened in the browser (PDF, images) or downloaded with its visible name. */
export async function fileLink(f: CloudFile, download: boolean): Promise<string> {
  const { data, error } = await supabase.storage.from(BUCKET).createSignedUrl(f.path, 60, download ? { download: f.name } : undefined)
  if (error || !data) throw new Error('No se pudo abrir el archivo.')
  return data.signedUrl
}

const SIG_COLS = 'id, kind, participant_name, participant_rut, participant_birth, minor, signer_name, signer_rut, signer_relation, emergency_name, emergency_phone, health_notes, signature, signed_at, ip, items:consent_items(title, body, version, required, accepted)'
export async function signedConsent(id: string): Promise<SignedConsent> {
  const { data, error } = await supabase.from('consent_signatures').select(SIG_COLS).eq('id', id).single()
  if (error || !data) throw new Error('No se pudo cargar el consentimiento.')
  return data as unknown as SignedConsent
}

import type { Metadata } from 'next'
import { LegalPageClient } from './client'

export const metadata: Metadata = { title: 'Términos y condiciones · Código Marcial' }

export default function Page() {
  return <LegalPageClient />
}

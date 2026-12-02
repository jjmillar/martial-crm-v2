import { useQuery } from '@tanstack/react-query'
import { useSchool } from '../lib/school'
import { docsKey, listConsentDocuments } from './api'
import type { ConsentDocument, ConsentSchool } from './consentModel'

/** Inside the app: the active school as it goes on the consent sheets (logo, name, address) and its documents. */
export function useConsentSchool(): { school: ConsentSchool | null; documents: ConsentDocument[]; loading: boolean } {
  const { activeSchool } = useSchool()
  const docs = useQuery({ queryKey: docsKey(activeSchool?.id), queryFn: () => listConsentDocuments(activeSchool!.id), enabled: Boolean(activeSchool) })
  if (!activeSchool) return { school: null, documents: [], loading: false }
  return {
    school: { name: activeSchool.name, logo_url: activeSchool.logo_url, address: activeSchool.address, city: activeSchool.city },
    documents: (docs.data ?? []).filter((d) => d.active !== false),
    loading: docs.isLoading,
  }
}

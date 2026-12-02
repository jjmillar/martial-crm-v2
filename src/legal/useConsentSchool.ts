import { useQuery } from '@tanstack/react-query'
import { useSchool } from '../lib/school'
import { artsKey, listArts } from '../modules/artes/api'
import type { ConsentSchool } from './consentModel'

/** Inside the app: the active school as it goes on the consent sheet (logo, name, address) and its arts. */
export function useConsentSchool(): { school: ConsentSchool | null; arts: string[] } {
  const { activeSchool } = useSchool()
  const arts = useQuery({ queryKey: artsKey(activeSchool?.id), queryFn: () => listArts(activeSchool!.id), enabled: Boolean(activeSchool) })
  if (!activeSchool) return { school: null, arts: [] }
  return {
    school: { name: activeSchool.name, logo_url: activeSchool.logo_url, address: activeSchool.address, city: activeSchool.city },
    arts: (arts.data ?? []).filter((a) => a.active).map((a) => a.name),
  }
}

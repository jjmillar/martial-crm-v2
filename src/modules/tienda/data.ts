import { useQuery } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { catalogKey, listCatalog, listOrders, ordersKey } from './api'

/** The active school's catalog (staff: everything; students: what RLS lets them see, i.e. active products). */
export function useCatalog() {
  const { activeSchool } = useSchool()
  const schoolId = activeSchool?.id
  return useQuery({ queryKey: catalogKey(schoolId), queryFn: () => listCatalog(schoolId!), enabled: Boolean(schoolId) })
}

/** Orders of the school (staff) or of one student (portal). */
export function useShopOrders(filter: { schoolId?: string; studentId?: string }) {
  const k = filter.schoolId ? `school:${filter.schoolId}` : filter.studentId ? `student:${filter.studentId}` : undefined
  return useQuery({
    queryKey: ordersKey(k),
    queryFn: () => listOrders(filter.schoolId ? { schoolId: filter.schoolId } : { studentIds: [filter.studentId!] }),
    enabled: Boolean(k),
  })
}

import { useQuery } from '@tanstack/react-query'
import { useSchool } from '../../lib/school'
import { answerableKey, myAnswerable } from './api'

/** Classes the signed-in student (or guardian) can still answer. Only asked in the student portal. */
export function useAnswerable(enabled = true) {
  const { role } = useSchool()
  return useQuery({ queryKey: answerableKey, queryFn: myAnswerable, enabled: enabled && role === 'alumno', staleTime: 30_000 })
}

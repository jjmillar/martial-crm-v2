import type { ModuleManifest } from '../types'

// Tienda: staff sell and manage the catalog; students (and guardians) buy from the catalog in their portal.
export const tienda: ModuleManifest = {
  id: 'tienda',
  label: 'Tienda',
  path: 'tienda',
  roles: ['ceo', 'admin', 'user', 'alumno'],
  icon: 'bag',
  navGroup: 'principal',
}

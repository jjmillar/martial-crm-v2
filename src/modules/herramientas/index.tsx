import type { ModuleManifest } from '../types'

// Herramientas: tools for the school's team during class (timer, tournaments…). One accordion per tool, like Ajustes.
export const herramientas: ModuleManifest = {
  id: 'herramientas',
  label: 'Herramientas',
  path: 'herramientas',
  roles: ['ceo', 'admin', 'user'],
  icon: 'tool',
  navGroup: 'principal',
}

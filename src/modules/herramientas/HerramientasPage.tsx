import { useEffect } from 'react'
import { useLocation } from '../../lib/nav'
import { useAuth } from '../../lib/auth'
import { useSchool } from '../../lib/school'
import { Acc } from '../../ui/Accordion'
import { openFromHash } from '../../ui/openFromHash'
import { Temporizador } from './timer/Temporizador'
import { Torneos } from './torneos/Torneos'

// Herramientas (odd/tasks/herramientas.md S1): every tool is a closed accordion, opened by tapping it or from the hash
// (#temporizador, #torneos). A new tool is one more <Acc>.
export function HerramientasPage() {
  const { activeSchool, role } = useSchool()
  const { user } = useAuth()
  const location = useLocation()
  useEffect(() => {
    const t = setTimeout(() => openFromHash(location.hash), 50)
    return () => clearTimeout(t)
  }, [location.hash])

  const canManage = role === 'ceo' || role === 'admin'
  return (
    <div className="ajustes herramientas">
      <header className="page-head">
        <h1>Herramientas</h1>
        <p className="hint">Para usar en clases y eventos. Toca una herramienta para abrirla.</p>
      </header>
      {!activeSchool && <p className="hint">Elige una escuela para usar las herramientas.</p>}
      {activeSchool && (
        <>
          <Acc id="temporizador" icon="timer" title="Temporizador" hint="Rounds, descansos y rutinas guardadas, en pantalla completa">
            <Temporizador key={activeSchool.id} schoolId={activeSchool.id} userId={user?.id ?? null} canManage={canManage} />
          </Acc>
          <Acc id="torneos" icon="trophy" title="Torneos" hint="Llaves, ligas y grupos con categorías, alumnos e invitados, sorteados al azar">
            <Torneos key={activeSchool.id} schoolId={activeSchool.id} userId={user?.id ?? null} canManage={canManage} />
          </Acc>
        </>
      )}
    </div>
  )
}

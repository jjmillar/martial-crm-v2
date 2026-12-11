import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from '../../lib/nav'
import { useAuth } from '../../lib/auth'
import { useSchool } from '../../lib/school'
import { consentStatusKey, myConsentStatus } from '../../legal/api'
import { flash } from '../../ui/flashEvent'
import { TourFrame, type TourAction } from './spotlight'
import {
  STUDENT_TASKS, moveStudent, readStudentTour, shouldAutoStartStudent, writeStudentTour, type StudentStep, type StudentTourSaved,
} from './alumnoTour'

// The student's first-run tour (odd/tasks/tutorial-alumno.md S1–S3): where their level, attendance, payments, the
// school store and profile are, lit up on the real pages with the same spotlight as the team tour. Nothing to create: they move with
// "Siguiente" / "Atrás" and can leave at any moment.

type Def = { route: string; target?: string; title: string; text: string }

const DEFS: Record<StudentStep, Def> = {
  intro: {
    route: '',
    title: 'Te damos la bienvenida',
    text: 'En cinco pasos te mostramos dónde está lo importante: tu nivel, tu asistencia, tus pagos, la tienda y tu ficha. Es menos de un minuto.',
  },
  nivel: {
    route: '/app/inicio',
    target: '[data-tour="st-nivel"]',
    title: 'Tu nivel',
    text: 'Cada clase que tu escuela confirma suma XP: subes de nivel y crecen las skills de esa clase. Más abajo están tus cinturones y logros.',
  },
  asistencia: {
    route: '/app/inicio',
    target: '[data-tour="st-asistencia"]',
    title: 'Marca tu asistencia',
    text: 'Desde 1 hora antes de la clase toca «Marcar», o escanea el QR de la sala. Queda «Por aprobar» hasta que tu escuela la confirma.',
  },
  pagos: {
    route: '/app/pagos',
    target: '.my-pays-page #planes',
    title: 'Pagos y planes',
    text: 'Aquí eliges tu plan y pagas lo pendiente, por transferencia o en efectivo. Después toca «Ya pagué» y tu escuela lo confirma.',
  },
  tienda: {
    route: '/app/tienda',
    target: '[data-tour="st-tienda"]',
    title: 'La tienda de tu escuela',
    text: 'Pide gis, poleras y lo que venda tu escuela. Lo pagas como cualquier pago y lo retiras en la escuela.',
  },
  ficha: {
    route: '/app/ajustes#mi-ficha',
    target: '#mi-ficha > summary',
    title: 'Tu ficha',
    text: 'Mantén al día tu teléfono, tu contacto de emergencia y tus datos de salud. Tu escuela los necesita si pasa algo en clase.',
  },
  fin: {
    route: '',
    title: 'Listo para entrenar',
    text: 'Si tienes dudas, en Ajustes → Ayuda están las preguntas frecuentes, un tutorial de cada parte y este mismo recorrido.',
  },
}

const samePath = (route: string, pathname: string) => route.split('#')[0] === pathname

export function StudentTour() {
  const { user } = useAuth()
  const userId = user?.id
  const { role, loading, myStudent, wards, activeSchool } = useSchool()
  const location = useLocation()
  const navigate = useNavigate()
  // undefined = not read yet (so it never auto-starts before we know what was saved)
  const [saved, setSaved] = useState<StudentTourSaved | null | undefined>(undefined)
  const isStudent = role === 'alumno' && Boolean(myStudent || wards.length)

  useEffect(() => {
    if (!userId) return
    const sync = () => setSaved(readStudentTour(userId))
    sync()
    window.addEventListener('mcrm:tour', sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener('mcrm:tour', sync); window.removeEventListener('storage', sync) }
  }, [userId])

  // Only asked while the tour could still start by itself: the consent card comes first.
  const consent = useQuery({ queryKey: consentStatusKey, queryFn: myConsentStatus, enabled: isStudent && saved === null })
  const consentPending = consent.data ? consent.data.some((r) => r.missing > 0) : null

  useEffect(() => {
    if (userId && saved !== undefined && shouldAutoStartStudent({ role, loading, isStudent, createdAt: user?.created_at, consentPending, saved })) {
      writeStudentTour(userId, { status: 'active', step: 'intro' })
    }
  }, [userId, user?.created_at, saved, role, loading, isStudent, consentPending])

  if (!userId || !isStudent || saved?.status !== 'active') return null
  const step = saved.step
  const go = (s: StudentStep) => {
    writeStudentTour(userId, { status: 'active', step: s })
    if (DEFS[s].route) navigate(DEFS[s].route)
  }
  const skip = () => { writeStudentTour(userId, { status: 'skipped', step }); flash('Puedes volver a verlo en Ajustes → Ayuda.') }
  return (
    <StudentTourView
      step={step}
      school={activeSchool?.name ?? null}
      pathname={location.pathname}
      onGo={go}
      onFinish={() => { writeStudentTour(userId, { status: 'done', step: 'fin' }); navigate('/app/inicio') }}
      onSkip={skip}
    />
  )
}

type ViewProps = {
  step: StudentStep
  school: string | null
  pathname: string
  onGo: (s: StudentStep) => void
  onFinish: () => void
  onSkip: () => void
}

export function StudentTourView({ step, school, pathname, onGo, onFinish, onSkip }: ViewProps) {
  const def = DEFS[step]
  const framed = step === 'intro' || step === 'fin'
  const task = STUDENT_TASKS.indexOf(step)
  const onRoute = Boolean(def.route) && samePath(def.route, pathname)

  let primary: TourAction
  let secondary: TourAction | null = null
  if (step === 'intro') {
    primary = { label: 'Empezar', run: () => onGo('nivel') }
    secondary = { label: 'Ahora no', run: onSkip }
  } else if (step === 'fin') {
    primary = { label: 'Terminar', run: onFinish, arrow: false }
  } else {
    // Off its page (the person moved on their own): bring them back before going on.
    primary = onRoute ? { label: 'Siguiente', run: () => onGo(moveStudent(step, 1)) } : { label: 'Ir al paso', run: () => onGo(step) }
    secondary = { label: 'Atrás', run: () => onGo(moveStudent(step, -1)) }
  }

  return (
    <TourFrame
      target={onRoute ? def.target ?? null : null}
      framed={framed}
      stepKey={step}
      title={step === 'intro' && school ? `Te damos la bienvenida a ${school}` : def.title}
      text={def.text}
      progress={task >= 0 ? { current: task, total: STUDENT_TASKS.length, doneUpTo: task } : null}
      onSkip={framed ? undefined : onSkip}
      secondary={secondary}
      primary={primary}
    />
  )
}

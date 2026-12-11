import { useEffect, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useLocation, useNavigate } from '../../lib/nav'
import { useAuth } from '../../lib/auth'
import { useSchool } from '../../lib/school'
import { flash } from '../../ui/flashEvent'
import { TourFrame } from './spotlight'
import { classesKey, listClasses } from '../clases/api'
import { listTeachers, teachersKey } from '../profesores/api'
import { listPlans, plansKey } from '../planes/api'
import { TOUR_TASKS, nextStep, readTour, shouldAutoStart, stepDone, writeTour, type TourCounts, type TourSaved, type TourStep } from './tour'

// The first-run guided tour (odd/tasks/tutorial.md S1–S3), drawn on the real pages. A spotlight dims everything
// around the control to use and glides from one control to the next; a coach card sits beside it. The page is never
// blocked: the dimming lets clicks through, and the person fills the real forms (the card docks there).

type Def = {
  route: string
  /** The form this step opens: there the card docks and gives the short version. */
  form?: string
  target?: string
  title: string
  text: string
  formText?: string
  doneTitle?: string
  doneText?: string
}

const DEFS: Record<TourStep, Def> = {
  intro: {
    route: '',
    title: 'Armemos tu escuela',
    text: 'Cuatro pasos cortos: tu escuela, una clase, un profesor y un plan. Son unos 5 minutos y lo demás lo completas cuando quieras.',
  },
  escuela: {
    route: '/app/escuelas',
    target: '[data-tour="escuela"]',
    title: 'Crea tu escuela',
    text: 'Escribe el nombre y elige el arte marcial que enseñas. Logo, dirección y contacto pueden esperar.',
    doneTitle: 'Escuela creada',
    doneText: 'Ahora, la primera clase.',
  },
  clase: {
    route: '/app/escuelas#clases',
    form: '/app/clases/',
    target: '[data-tour="nueva-clase"]',
    title: 'Agrega una clase',
    text: 'Con su nombre y al menos un horario semanal aparece en el calendario, en asistencia y en tu página.',
    formText: 'Ponle nombre y agrega un horario en «Horarios semanales». Después guarda.',
    doneTitle: 'Clase creada',
    doneText: 'Sigue quien la enseña.',
  },
  profesor: {
    route: '/app/miembros#profesores',
    form: '/app/profesores/',
    target: '[data-tour="nuevo-profesor"]',
    title: 'Suma un profesor',
    text: 'Basta con nombre y primer apellido. Después lo asignas a la clase desde su ficha.',
    formText: 'Nombre y primer apellido bastan. Guarda y seguimos.',
    doneTitle: 'Profesor agregado',
    doneText: 'Falta ver cómo se cobra.',
  },
  plan: {
    route: '/app/contabilidad#planes',
    form: '/app/planes/',
    target: '[data-tour="nuevo-plan"]',
    title: 'Así se crea un plan',
    text: 'Un plan es lo que tus alumnos contratan: nombre, precio y cada cuánto se cobra. Ellos lo eligen y pagan desde su cuenta.',
    formText: 'Nombre, precio y ciclo de cobro. Guarda y queda a la vista de tus alumnos.',
    doneTitle: 'Plan creado',
    doneText: 'Tus alumnos ya pueden contratarlo.',
  },
  fin: {
    route: '',
    title: 'Tu escuela está lista',
    text: 'Ya puedes recibir alumnos. Este recorrido y los tutoriales de cada sección están en Ajustes → Ayuda.',
  },
}

const samePath = (route: string, pathname: string) => route.split('#')[0] === pathname

export function GuidedTour() {
  const { user } = useAuth()
  const userId = user?.id
  const { role, loading, schools, activeSchool } = useSchool()
  const location = useLocation()
  const navigate = useNavigate()
  // undefined = not read yet (so it never auto-starts before we know what was saved)
  const [saved, setSaved] = useState<TourSaved | null | undefined>(undefined)

  useEffect(() => {
    if (!userId) return
    const sync = () => setSaved(readTour(userId))
    sync()
    window.addEventListener('mcrm:tour', sync)
    window.addEventListener('storage', sync)
    return () => { window.removeEventListener('mcrm:tour', sync); window.removeEventListener('storage', sync) }
  }, [userId])

  useEffect(() => {
    if (userId && saved !== undefined && shouldAutoStart({ role, loading, schools: schools.length, saved })) {
      writeTour(userId, { status: 'active', step: 'intro' })
    }
  }, [userId, saved, role, loading, schools.length])

  const active = saved?.status === 'active' && (role === 'ceo' || role === 'admin')
  const schoolId = activeSchool?.id
  const on = active && Boolean(schoolId)
  const classes = useQuery({ queryKey: classesKey(schoolId), queryFn: () => listClasses(schoolId!), enabled: on })
  const teachers = useQuery({ queryKey: teachersKey(schoolId), queryFn: () => listTeachers(schoolId!), enabled: on })
  const plans = useQuery({ queryKey: plansKey(schoolId), queryFn: () => listPlans(schoolId!), enabled: on })
  const counts: TourCounts = {
    schools: schools.length,
    classes: classes.data?.length ?? null,
    teachers: teachers.data?.length ?? null,
    plans: plans.data?.length ?? null,
  }

  if (!active || !userId || !saved) return null
  return (
    <TourView
      step={saved.step}
      counts={counts}
      pathname={location.pathname}
      onGo={(s) => {
        writeTour(userId, { status: 'active', step: s })
        if (DEFS[s].route) navigate(DEFS[s].route)
      }}
      onFinish={() => { writeTour(userId, { status: 'done', step: 'fin' }); navigate('/app/inicio') }}
      onSkip={() => { writeTour(userId, { status: 'skipped', step: saved.step }); flash('Puedes retomar el recorrido en Ajustes → Ayuda.') }}
    />
  )
}

type ViewProps = {
  step: TourStep
  counts: TourCounts
  pathname: string
  onGo: (s: TourStep) => void
  onFinish: () => void
  onSkip: () => void
}

/** The drawing: separate from the data so it can be tested and reused. */
export function TourView({ step, counts, pathname, onGo, onFinish, onSkip }: ViewProps) {
  const def = DEFS[step]
  const done = stepDone(step, counts)
  const task = TOUR_TASKS.indexOf(step)
  const framed = step === 'intro' || step === 'fin'
  const onRoute = Boolean(def.route) && samePath(def.route, pathname)
  const onForm = Boolean(def.form) && pathname.startsWith(def.form!)
  const wantsSpot = !framed && !done && onRoute && Boolean(def.target)

  let title = def.title
  let text = def.text
  let primary: { label: string; run: () => void } | null = null
  let secondary: { label: string; run: () => void } | null = null
  if (step === 'intro') {
    primary = { label: 'Empezar', run: () => onGo('escuela') }
    secondary = { label: 'Lo hago solo', run: onSkip }
  } else if (step === 'fin') {
    primary = { label: 'Terminar', run: onFinish }
  } else if (done) {
    title = def.doneTitle ?? title
    text = def.doneText ?? text
    primary = { label: step === 'plan' ? 'Terminar recorrido' : 'Seguir', run: () => onGo(nextStep(step)) }
  } else if (onForm) {
    text = def.formText ?? text
  } else if (!onRoute) {
    primary = { label: 'Ir al paso', run: () => onGo(step) }
  }
  if (step === 'plan' && !done) secondary = { label: 'Lo veo después', run: () => onGo('fin') }

  return (
    <TourFrame
      target={wantsSpot ? def.target! : null}
      framed={framed}
      stepKey={`${step}-${done}-${onForm}`}
      title={title}
      text={text}
      done={done}
      progress={task >= 0 ? { current: task, total: TOUR_TASKS.length, doneUpTo: task + (done ? 1 : 0) } : null}
      onSkip={step !== 'intro' && step !== 'fin' ? onSkip : undefined}
      secondary={secondary}
      primary={primary && { ...primary, arrow: step !== 'fin' }}
    />
  )
}

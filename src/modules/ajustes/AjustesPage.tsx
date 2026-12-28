import { useEffect, useState } from 'react'
import { ConsentDocsSettings } from '../../legal/ConsentDocsSettings'
import { useLocation, useNavigate } from '../../lib/nav'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useAuth } from '../../lib/auth'
import { useSchool } from '../../lib/school'
import { Acc } from '../../ui/Accordion'
import { openFromHash } from '../../ui/openFromHash'
import { Icon } from '../../ui/Icon'
import { CuentaSections } from '../cuenta/CuentaPage'
import { listEmailLog, sendTemplate } from './api'
import { Agendamiento } from './Agendamiento'
import { Catalogo } from './Catalogo'
import { EscuelaPerfil } from './EscuelaPerfil'
import { LandingSettings } from './LandingSettings'
import { Exportar } from './Exportar'
import { PasarelaPago } from './PasarelaPago'
import { Actividad } from './Actividad'
import { ArtesMarciales } from '../artes/ArtesMarciales'
import { artsKey, listArts } from '../artes/api'
import { QrCheckIn } from './QrCheckIn'
import { PreguntasClase } from './PreguntasClase'
import { Ayuda } from '../ayuda/Ayuda'
import { Nube } from '../nube/Nube'

const dateFmt = new Intl.DateTimeFormat('es-CL', { dateStyle: 'medium', timeStyle: 'short' })

// Every block is a closed accordion. School settings for CEO/admin; "Mi cuenta" for everyone.
export function AjustesPage() {
  const { activeSchool, role } = useSchool()
  const location = useLocation()
  const manages = Boolean(activeSchool) && (role === 'ceo' || role === 'admin')
  const navigate = useNavigate()
  useEffect(() => {
    // Escuelas moved to its own menu: old "Ajustes → Escuelas" links go there.
    if (location.hash === '#escuelas') return navigate('/app/escuelas#escuelas', { replace: true })
    const t = setTimeout(() => openFromHash(location.hash), 50)
    return () => clearTimeout(t)
  }, [location.hash, navigate])

  return (
    <div className="ajustes">
      <header className="page-head">
        <h1>Ajustes</h1>
        <p className="hint">{manages ? 'Toca una sección para abrirla.' : 'Tu perfil y contraseña.'}</p>
      </header>
      {manages && <SchoolSections />}
      <CuentaSections />
      <h2 className="acc-group">Ayuda</h2>
      <Acc id="ayuda" icon="help" title="Tutoriales y preguntas frecuentes" hint="Cómo hacer lo principal en cada sección, paso a paso">
        <Ayuda />
      </Acc>
    </div>
  )
}

function SchoolSections() {
  const { activeSchool, role } = useSchool()
  const school = activeSchool!
  const arts = useQuery({ queryKey: artsKey(school.id), queryFn: () => listArts(school.id) })
  const noArts = Boolean(arts.data && !arts.data.some((a) => a.active))
  return (
    <>
      <h2 className="acc-group">Escuela</h2>
      <Acc id="escuela" icon="school" title="Datos de la escuela" hint={noArts ? 'Falta elegir las artes marciales que imparte' : 'Nombre, logo, contacto, artes marciales y matrícula'}>
        <EscuelaPerfil key={school.id} school={school} embedded />
      </Acc>
      <Acc id="landing" icon="globe" title="Landing page" hint="Página pública, colores y fotos">
        <LandingSettings key={`landing-${school.id}`} school={school} />
      </Acc>
      <Acc id="pasarela" icon="wallet" title="Pasarela de pago" hint="Datos de transferencia para que tus alumnos paguen">
        <PasarelaPago key={`pay-${school.id}`} school={school} />
      </Acc>
      <Acc id="agendamiento" icon="calendar" title="Agendamiento" hint="Clases de prueba gratis desde la landing">
        <Agendamiento key={`agenda-${school.id}`} school={school} />
      </Acc>
      <Acc id="consentimientos" icon="edit" title="Consentimientos informados" hint="Lo que firman los alumnos al agendar una clase de prueba y al crear su cuenta">
        <ConsentDocsSettings key={`consents-${school.id}`} school={school} />
      </Acc>
      <Acc id="nube" icon="cloud" title="Nube" hint="Documentos de la escuela y los consentimientos firmados en PDF">
        <Nube key={`nube-${school.id}`} school={school} />
      </Acc>
      <Acc id="qr" icon="qr" title="Check-in con QR" hint="QR para pegar en la sala: el alumno lo escanea y queda su asistencia">
        <QrCheckIn key={`qr-${school.id}`} school={school} />
      </Acc>
      <Acc id="preguntas" icon="chat" title="Preguntas de la clase" hint="Lo que responden los alumnos al marcar asistencia: +10 XP si un profesor las aprueba">
        <PreguntasClase key={`preguntas-${school.id}`} schoolId={school.id} />
      </Acc>
      <Acc id="artes" icon="teacher" title="Artes marciales" hint="Las artes que enseña la escuela y sus cinturones (adultos y kids)">
        <ArtesMarciales key={`artes-${school.id}`} schoolId={school.id} />
      </Acc>
      <Acc id="catalogos" icon="plan" title="Catálogos" hint="Skills e insignias">
        <p className="hint">Listas que usa toda la escuela (las disciplinas son las artes de «Artes marciales»). Desactivar oculta un elemento de las opciones sin borrar su historial.</p>
        <div className="catalog-grid">
          <Catalogo table="tags" schoolId={school.id} canEdit withIcon title="Skills" description="Clasifican las clases y son lo que entrenan los alumnos: cada asistencia confirmada suma XP a las skills de esa clase." placeholder="Ej: Guardia, Derribos" />
          <Catalogo table="school_badges" schoolId={school.id} canEdit withIcon title="Insignias" description="Logros propios de la escuela que el equipo otorga a mano desde la ficha del alumno (ej: Mejor compañero)." placeholder="Ej: Mejor compañero 2026" />
        </div>
      </Acc>
      <Acc id="exportar" icon="share" title="Exportar datos" hint="Archivos CSV para Excel o Sheets">
        <Exportar schoolId={school.id} schoolName={school.name} />
      </Acc>
      {role === 'ceo' && (
        <Acc id="actividad" icon="lock" title="Registro de actividad" hint="Quién cambió datos bancarios, pagos y roles">
          <Actividad schoolId={school.id} />
        </Acc>
      )}
      <Acc id="correos" icon="mail" title="Correos" hint="Correo de prueba e historial de envíos">
        <Correos schoolId={school.id} />
      </Acc>
    </>
  )
}

function Correos({ schoolId }: { schoolId: string }) {
  const { user } = useAuth()
  const qc = useQueryClient()
  const key = ['email_log', schoolId]
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const log = useQuery({ queryKey: key, queryFn: () => listEmailLog(schoolId) })
  const test = useMutation({
    mutationFn: () => sendTemplate('test', schoolId),
    onMutate: () => { setNotice(null); setError(null) },
    onSuccess: () => setNotice(`Enviado a ${user?.email}. Revisa tu bandeja (y spam).`),
    onError: (e: Error) => setError(e.message),
    onSettled: () => qc.invalidateQueries({ queryKey: key }),
  })

  return (
    <>
      <div className="ajustes__section-head">
        <p className="hint">Invitaciones, avisos de pago e informativos salen desde Código Marcial. Envíate uno de prueba para revisar cómo llega.</p>
        <button className="btn" type="button" onClick={() => test.mutate()} disabled={test.isPending}>
          <Icon name="mail" size={16} /> {test.isPending ? 'Enviando…' : 'Enviarme un correo de prueba'}
        </button>
      </div>
      {notice && <p className="alert alert--ok" role="status">{notice}</p>}
      {error && <p className="alert" role="alert">{error}</p>}

      <h3 className="ajustes__sub">Últimos envíos</h3>
      {log.isLoading && <p className="hint">Cargando…</p>}
      {log.isError && <p className="alert">No se pudo cargar el historial.</p>}
      {log.data?.length === 0 && <p className="hint">Todavía no se ha enviado ningún correo desde esta escuela.</p>}
      {Boolean(log.data?.length) && (
        <ul className="email-log">
          {log.data!.map((r) => (
            <li key={r.id} className="email-log__row">
              <span className={`status-dot status-dot--${r.status}`} aria-hidden="true" />
              <div className="email-log__main">
                <strong>{r.subject}</strong>
                <span className="hint">{r.to_email} · {dateFmt.format(new Date(r.created_at))}</span>
              </div>
              <span className={`tag tag--${r.status}`}>{r.status === 'sent' ? 'Enviado' : 'Falló'}</span>
            </li>
          ))}
        </ul>
      )}
    </>
  )
}

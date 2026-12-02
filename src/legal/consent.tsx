import type { ReactNode } from 'react'
import type { ConsentKind, ConsentSchool } from './consentModel'

// The consent text and the sheet header (rules and versions in consentModel.ts).
type TextProps = { school: ConsentSchool; kind: ConsentKind; minor: boolean; arts?: string[] }

/** The consent body. `version` picks the text a consent was signed with (only one exists so far). */
export function ConsentText({ school, kind, minor, arts = [] }: TextProps & { version?: string }) {
  const disciplines = arts.length ? arts.join(', ') : 'las artes marciales y disciplinas de combate que imparte'
  const who = minor ? 'el o la participante (menor de edad, representado por quien firma)' : 'el o la participante'
  return (
    <>
      <p>
        Este documento explica lo que implica entrenar en <b>{school.name}</b> (la «Escuela»){kind === 'prueba' ? ' durante la clase de prueba' : ''}, para que la decisión de participar se tome de forma libre e informada. Lo firma {who}{minor ? ': su madre, padre o representante legal' : ''}.
      </p>

      <h3>1. La actividad</h3>
      <p>La Escuela enseña {disciplines}. Las clases incluyen calentamiento y preparación física, técnica de pie y en el suelo, caídas, proyecciones, golpes, controles, luxaciones o estrangulaciones según la disciplina, y práctica con compañeros (incluido el combate o «sparring» controlado cuando el nivel lo permita).</p>

      <h3>2. Riesgos propios de la práctica</h3>
      <p>Aun con supervisión y buenas prácticas, las artes marciales son actividades de contacto con riesgos que no se pueden eliminar del todo. Los más frecuentes son contusiones, raspaduras, calambres, distensiones y esguinces. Con menor frecuencia pueden ocurrir luxaciones, fracturas, lesiones dentales u oculares, conmociones y, de forma excepcional, lesiones graves. También existe el contagio de infecciones de la piel propio de los deportes de contacto.</p>

      <h3>3. Lo que hace la Escuela para cuidar al participante</h3>
      <ul>
        <li>Clases dirigidas por instructores, con progresión según edad, nivel y condición física.</li>
        <li>Reglas de seguridad: abandonar o «golpear» (tap) detiene la técnica de inmediato; nadie está obligado a hacer un ejercicio o un combate que no quiera.</li>
        <li>Recinto, tatami e implementos en condiciones adecuadas de higiene y mantención.</li>
        <li>Un protocolo de emergencia y un protocolo de prevención del acoso, el abuso sexual, la discriminación y el maltrato en la actividad deportiva (Ley 21.605).</li>
      </ul>

      <h3>4. Declaración de salud</h3>
      <p>Quien firma declara que, según su conocimiento, {minor ? 'el o la menor' : 'el o la participante'} no tiene una condición de salud que le impida practicar actividad física de contacto, o que la informa en este documento. Recomendamos una evaluación médica antes de empezar, en especial ante enfermedades cardíacas, respiratorias, epilepsia, lesiones o cirugías recientes, embarazo o tratamientos en curso. Se compromete a informar a la Escuela cualquier cambio en su estado de salud.</p>

      <h3>5. Normas del participante</h3>
      <ul>
        <li>Seguir las instrucciones del instructor y las reglas de la Escuela; entrenar con control y respeto por los compañeros.</li>
        <li>Mantener higiene personal y uñas cortas; usar la indumentaria y protecciones que se indiquen; no entrenar con heridas abiertas o infecciones de la piel.</li>
        <li>Avisar de inmediato cualquier molestia, lesión o malestar durante la clase.</li>
        <li>Usar lo aprendido solo en el entrenamiento, la competencia o la legítima defensa.</li>
      </ul>

      <h3>6. Emergencias</h3>
      <p>Ante un accidente, la Escuela prestará los primeros auxilios que estén a su alcance, llamará al contacto de emergencia indicado y, si es necesario, a los servicios de emergencia (SAMU 131), autorizándose el traslado al centro de salud más cercano. Los costos de atención médica se rigen por el sistema de salud y los seguros de cada participante.</p>

      <h3>7. Responsabilidad</h3>
      <p>Quien firma acepta los riesgos propios de la actividad descritos arriba. Este consentimiento <b>no libera a la Escuela de su responsabilidad</b> por los daños que se deban a su propia negligencia o a incumplimientos de sus deberes de seguridad, conforme a la ley (incluido el artículo 16 de la Ley 19.496 de protección de los derechos de los consumidores).</p>

      {minor && (
        <>
          <h3>8. Participantes menores de edad</h3>
          <p>Quien firma declara ser la madre, el padre o el representante legal del o la menor y estar facultado para autorizar su participación. Declara que conversó con el o la menor sobre la actividad y que está de acuerdo en participar, según su edad y madurez (Ley 21.430: interés superior del niño, autonomía progresiva y derecho a ser oído). El o la menor puede dejar de participar cuando quiera. La Escuela informará al apoderado los accidentes y situaciones relevantes, y cualquier hecho de acoso, abuso o maltrato será tratado según su protocolo y denunciado cuando corresponda.</p>
        </>
      )}

      <h3>{minor ? 9 : 8}. Datos personales</h3>
      <p>La Escuela es responsable de los datos de este documento y los usa solo para gestionar la participación, la seguridad y las emergencias del participante. La información de salud es un <b>dato sensible</b>: se entrega de forma voluntaria y expresa, la ven solo los administradores de la Escuela y no se comparte con terceros, salvo con servicios de emergencia cuando sea necesario. Se pueden ejercer los derechos de acceso, rectificación, supresión, oposición y portabilidad ante la Escuela (Ley 19.628, modificada por la Ley 21.719). La plataforma Martial CRM guarda estos datos por encargo de la Escuela.</p>

      <h3>{minor ? 10 : 9}. Uso de imagen</h3>
      <p>Solo si quien firma lo autoriza más abajo, la Escuela podrá publicar fotos o videos de las clases en que aparezca el participante en sus redes y su sitio. Es voluntario, no afecta la participación y se puede revocar en cualquier momento pidiéndolo a la Escuela.</p>

      <h3>{minor ? 11 : 10}. Vigencia y firma</h3>
      <p>{kind === 'prueba' ? 'Este consentimiento vale para la clase de prueba agendada.' : 'Este consentimiento vale mientras el participante entrene en la Escuela, y se puede revocar por escrito en cualquier momento.'} Se firma de forma electrónica: el nombre, el RUT y la firma dibujada, junto con la fecha, la hora y la conexión desde donde se firmó, constituyen una firma electrónica simple con el mismo valor que una firma en papel (Ley 19.799).</p>
    </>
  )
}

export function ConsentHeader({ school, children }: { school: ConsentSchool; children?: ReactNode }) {
  return (
    <header className="consent-sheet__head">
      {school.logo_url
        ? <img className="consent-sheet__logo" src={school.logo_url} alt={`Logo de ${school.name}`} />
        : <span className="consent-sheet__mono" aria-hidden="true">{school.name.slice(0, 2).toUpperCase()}</span>}
      <div>
        <strong className="consent-sheet__school">{school.name}</strong>
        {(school.address || school.city) && <span className="consent-sheet__addr">{[school.address, school.city].filter(Boolean).join(', ')}</span>}
      </div>
      {children}
    </header>
  )
}

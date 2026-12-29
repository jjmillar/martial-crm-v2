import type { AppRole } from '../types'

// Ajustes → Ayuda (odd/tasks/tutorial.md S4–S6). Every text names real menus and buttons (checked in the code);
// **text** marks a UI name and is shown in bold.

export type Audience = 'equipo' | 'alumno'
export type Tutorial = {
  id: string
  title: string
  /** One line: what you get out of it. */
  summary: string
  audience: Audience
  /** Narrower than the audience (e.g. only the owner). */
  roles?: AppRole[]
  steps: string[]
  /** Where it happens: shown at the end as "Para más información, …". */
  more?: { text: string; menu: string; to: string }
  /** The first tutorial: can replay the guided tour on the real pages. */
  tour?: boolean
}
export type Faq = { q: string; a: string; audience: Audience | 'todos'; roles?: AppRole[] }

const SETUP: AppRole[] = ['ceo', 'admin']

export const TUTORIALS: Tutorial[] = [
  {
    id: 'primeros-pasos',
    title: 'Primeros pasos',
    summary: 'Lo mínimo para empezar: tu escuela, una clase, un profesor y un plan.',
    audience: 'equipo',
    roles: SETUP,
    tour: true,
    steps: [
      'En **Escuelas**, crea tu escuela: basta con el nombre y el arte marcial que enseñas.',
      'En **Escuelas → Clases**, toca **Nueva clase**, ponle nombre y agrega al menos un horario semanal.',
      'En **Miembros → Profesores**, toca **Nuevo profesor**: nombre y primer apellido bastan.',
      'En **Contabilidad → Planes**, toca **Nuevo plan** con su nombre, precio y ciclo de cobro. Es lo que tus alumnos contratan.',
    ],
    more: { text: 'ver tus escuelas', menu: 'Escuelas', to: '/app/escuelas' },
  },
  {
    id: 'alumnos',
    title: 'Alumnos',
    summary: 'Agrégalos a mano o deja que se registren desde tu página.',
    audience: 'equipo',
    steps: [
      'En **Miembros → Alumnos**, toca **Nuevo alumno** y completa su ficha.',
      'Si se registran desde tu página pública, aparecen en **Tareas → Aprobaciones**: revísalos y apruébalos para darles acceso.',
      'Para que un alumno que agregaste entre a su portal, abre su ficha y en **Cuenta y vínculos** crea su acceso con correo y contraseña inicial.',
      'Desde su portal, el alumno marca asistencia, ve su nivel, sus skills y sus logros, paga sus planes y compra en la tienda.',
    ],
    more: { text: 'ver tus alumnos', menu: 'Miembros', to: '/app/miembros#alumnos' },
  },
  {
    id: 'equipo',
    title: 'Tu equipo',
    summary: 'Invita a administradores y usuarios para que trabajen contigo.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Miembros → Administrativos**, toca **Invitar**.',
      'Escribe su correo y elige el rol: **Administrador** gestiona todo en la escuela; **Usuario** trabaja con alumnos, clases, asistencia y herramientas.',
      'La persona recibe un correo para crear su contraseña y entrar.',
      'Desde la misma lista puedes cambiarle el rol o quitarle el acceso.',
    ],
    more: { text: 'ver a tu equipo', menu: 'Miembros', to: '/app/miembros#administrativos' },
  },
  {
    id: 'asistencia',
    title: 'Tomar asistencia',
    summary: 'Por día, semana o mes, y con lo que marcan tus alumnos.',
    audience: 'equipo',
    steps: [
      'En **Escuelas → Asistencia**, elige **Día**, **Semana** o **Mes** y toca la clase.',
      'En la ventana de la clase, toca a cada alumno presente. Se guarda al instante.',
      'Lo que marcaron los alumnos desde su portal queda **Por aprobar**: apruébalo ahí mismo o con **Aprobar todos**.',
      'Las clases que terminaron sin asistencia aparecen en **Tareas**. Si no se hicieron, márcalas con **No se hizo**.',
    ],
    more: { text: 'tomar asistencia', menu: 'Escuelas', to: '/app/escuelas#asistencia' },
  },
  {
    id: 'qr',
    title: 'Check-in con QR',
    summary: 'Un QR en la sala para que tus alumnos marquen su asistencia.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Check-in con QR**, toca **Imprimir** y pega el QR en la sala.',
      'El alumno lo escanea con su celular y queda marcada su clase de hoy, desde una hora antes del inicio hasta que termina.',
      'Si está en la escuela (a menos de 150 m), queda confirmada. Si no, queda por aprobar.',
      'Si el QR se filtra, usa **Generar QR nuevo**: el anterior deja de funcionar y tienes que imprimir el nuevo.',
    ],
    more: { text: 'ver tu QR', menu: 'Ajustes', to: '/app/ajustes#qr' },
  },
  {
    id: 'preguntas',
    title: 'Preguntas de la clase',
    summary: 'Preguntas que responden los alumnos al marcar asistencia, a cambio de XP.',
    audience: 'equipo',
    steps: [
      'En **Ajustes → Preguntas de la clase**, el dueño o un administrador escribe hasta 3 preguntas (ej: ¿Qué técnica aprendiste hoy?).',
      'Cuando un alumno marca su asistencia, le aparecen las preguntas. Responder es opcional y puede hacerlo hasta 7 días después.',
      'Las respuestas llegan a **Tareas → Aprobaciones**: cualquier profesor las lee y toca **Aprobar** o **Rechazar**.',
      'Si las apruebas, el alumno suma 10 XP más por esa clase (cuando su asistencia también está aprobada).',
    ],
    more: { text: 'ver las preguntas', menu: 'Ajustes', to: '/app/ajustes#preguntas' },
  },
  {
    id: 'pagos',
    title: 'Pagos',
    summary: 'Cómo te pagan tus alumnos y cómo registras lo que recibes.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Pasarela de pago**, deja tus datos de transferencia: tus alumnos los ven al pagar.',
      'El alumno paga por transferencia o en efectivo y avisa con **Ya pagué**. Lo apruebas en **Tareas → Aprobaciones**.',
      'Si te pagan directo, en **Contabilidad → Pagos** toca **Registrar pago**.',
      'Si te pagan una parte, abre el pago y toca **Registrar abono** (transferencia o efectivo). Lo que falte sigue pendiente; con el último abono queda pagado.',
      'Un pago que reportó el alumno y aprobaste se ve con ✓✓; uno que marcaste tú, con ✓.',
    ],
    more: { text: 'ver los pagos', menu: 'Contabilidad', to: '/app/contabilidad#pagos' },
  },
  {
    id: 'tienda',
    title: 'Tienda',
    summary: 'Vende productos a tus alumnos y lleva el stock.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Tienda → Productos**, toca **Nuevo producto**: foto, nombre, precio y tallas o variantes con su stock.',
      'Tus alumnos ven el catálogo en su menú **Tienda**, piden y pagan por transferencia o en efectivo, como cualquier pago.',
      'Para una venta en la escuela, en **Tienda → Pedidos** toca **Nueva venta**: elige el alumno, los productos y si ya pagó.',
      'Abre un pedido para marcarlo **Entregado**, registrar un pago o cancelarlo (el stock vuelve a la tienda).',
      'Cuando llegue mercadería, toca **Reponer stock** y escribe el costo: queda en **Contabilidad → Egresos** como Mercadería.',
    ],
    more: { text: 'ver tu tienda', menu: 'Tienda', to: '/app/tienda' },
  },
  {
    id: 'logros',
    title: 'Cinturones y logros',
    summary: 'Registra el grado de cada alumno y sus logros: graduaciones, torneos e insignias.',
    audience: 'equipo',
    steps: [
      'En **Miembros → Alumnos**, abre la ficha del alumno. En **Artes marciales** eliges su cinturón, su grado y desde cuándo lo tiene.',
      'Más abajo, en **Logros**, toca **Nuevo logro** para sumar una **Graduación anterior**, un **Torneo** o una **Insignia** de tu escuela.',
      'Las insignias se crean en **Ajustes → Catálogos** (ej: Mejor compañero).',
      'Cuando un alumno registra un torneo desde su portal, llega a **Tareas → Aprobaciones**: toca **Aprobar** o **Rechazar**.',
      'Lo aprobado aparece en sus logros y, si lo publica, en su perfil público.',
    ],
    more: { text: 'ver tus alumnos', menu: 'Miembros', to: '/app/miembros#alumnos' },
  },
  {
    id: 'calendario',
    title: 'Calendario y tareas',
    summary: 'Tu semana de clases de un vistazo y una lista de pendientes del equipo.',
    audience: 'equipo',
    steps: [
      'En **Calendario** ves las clases de la semana. **Hoy** te trae al día actual y **Ver por horas** las ordena en la grilla.',
      'Toca una clase para tomar su asistencia ahí mismo.',
      'En **Tareas**, escribe en **Nueva tarea** algo por hacer (ej: llamar al apoderado de Ana) y muévela entre **Por hacer**, **En curso** y **Hecho**.',
      'Arriba, en la misma página, quedan las **Aprobaciones** y las clases sin asistencia.',
    ],
    more: { text: 'ver el calendario', menu: 'Calendario', to: '/app/calendario' },
  },
  {
    id: 'asistente',
    title: 'El asistente',
    summary: 'Pregunta por tu escuela en tus palabras y descarga informes.',
    audience: 'equipo',
    steps: [
      'Toca el globo del robot (en el celular, justo arriba del botón del menú) o escribe en **Pregúntale al asistente** en **Inicio**.',
      'Pregunta como le preguntarías a alguien del equipo: ¿Quién tiene pagos vencidos? ¿Quién no viene hace 3 semanas? ¿Cómo va el mes?',
      'Si la respuesta trae una tabla, toca **Descargar CSV** para abrirla en Excel o Sheets.',
      'Si preguntas cómo se hace algo, te lo explica y te ofrece **Llévame a** la sección.',
      'Solo ve lo que tú ya puedes ver y por ahora no cambia nada. Para empezar de cero, toca **Nueva conversación**.',
    ],
    more: { text: 'ir al inicio', menu: 'Inicio', to: '/app/inicio' },
  },
  {
    id: 'egresos',
    title: 'Egresos y comisiones',
    summary: 'Lo que gasta la escuela: gastos sueltos, cuentas fijas y lo que pagas a tus profesores.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Contabilidad → Egresos**, toca **Registrar egreso**: concepto, monto, fecha y si ya está pagado.',
      'Para lo que se repite cada mes (arriendo, cuentas), en **Pagos recurrentes** toca **Nuevo pago recurrente**: aparece solo cada mes por pagar.',
      'En **Comisiones de profesores**, toca **Agregar regla** para cada profesor: **Por clase dictada** o **Monto fijo al mes**.',
      'Con **Automática** las comisiones se calculan solas con las clases que dictó; con **Manual** las registras tú.',
    ],
    more: { text: 'ver los egresos', menu: 'Contabilidad', to: '/app/contabilidad#egresos' },
  },
  {
    id: 'consentimientos',
    title: 'Consentimientos informados',
    summary: 'Lo que firman tus alumnos al agendar una clase de prueba y al crear su cuenta.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Consentimientos informados** ya tienes documentos estándar. Ábrelos para ajustar el texto a tu escuela.',
      'Con **Nuevo documento** agregas otro: título, texto y quién debe firmarlo (**Clase de prueba**, **Cuenta de alumno** o **Menores de edad**). Marca si es **Obligatorio**.',
      'Toca **Ver cómo se ve en la hoja** para revisarlo con tu logo. Si cambias algo importante, activa **Pedir que lo firmen de nuevo**.',
      'En la ficha del alumno ves si firmó. Si no tiene celular, usa **Imprimir para firmar en papel**.',
      'Todo lo firmado queda en PDF en **Ajustes → Nube**, en la carpeta **Consentimientos firmados**.',
    ],
    more: { text: 'ver tus documentos', menu: 'Ajustes', to: '/app/ajustes#consentimientos' },
  },
  {
    id: 'nube',
    title: 'Nube de documentos',
    summary: 'Guarda los documentos de la escuela ordenados en carpetas.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Nube**, toca **Subir archivo**: PDF, fotos, Word, Excel o PowerPoint, hasta 5 MB cada uno.',
      'Con **Nueva carpeta** ordenas tus archivos (ej: Contratos, Seguros, Torneos). Abre un archivo para cambiarle el nombre o la carpeta.',
      'La carpeta **Consentimientos firmados** tiene todos los consentimientos de tu escuela en PDF: no se puede borrar.',
      'La barra de espacio muestra cuánto llevas usado. Solo el dueño y los administradores ven la nube.',
    ],
    more: { text: 'abrir la nube', menu: 'Ajustes', to: '/app/ajustes#nube' },
  },
  {
    id: 'temporizador',
    title: 'Temporizador de rounds',
    summary: 'Rounds de trabajo y descanso para la clase, con rutinas guardadas y pantalla completa.',
    audience: 'equipo',
    steps: [
      'En **Herramientas → Temporizador**, elige un ejemplo (**Boxeo**, **Tabata**, **Rolas BJJ**, **Circuito**) o arma tu rutina: rounds, preparación, descanso entre rounds y los bloques de cada round.',
      'Toca **Iniciar**. Suena un pitido en cada cambio y en los últimos 3 segundos; el ícono del parlante lo silencia.',
      'Toca el ícono de **Pantalla completa** para ver solo el reloj, grande, desde toda la sala. Esc o el mismo botón vuelve.',
      'Toca **Guardar rutina** y ponle un nombre: la ve todo el equipo en **Rutinas guardadas**, y **Usar** la carga.',
    ],
    more: { text: 'abrir el temporizador', menu: 'Herramientas', to: '/app/herramientas#temporizador' },
  },
  {
    id: 'torneos',
    title: 'Torneos',
    summary: 'Arma llaves, ligas o grupos con tus alumnos e invitados, sorteados al azar.',
    audience: 'equipo',
    steps: [
      'En **Herramientas → Torneos**, toca **Nuevo torneo**: nombre, fecha y formato (eliminación directa, liga o grupos + eliminación).',
      'Crea las categorías con **Por edad**, **Por cinturón** o **Por peso** (o **Otra categoría**) y ajusta sus reglas con el lápiz.',
      'Agrega participantes: busca a tus alumnos por nombre o toca **Agregar invitado** para alguien de otro club. Después toca **Repartir en categorías**.',
      'En **Sorteo y llaves**, toca **Sortear** en cada categoría (o **Sortear todas**). El orden es al azar y puedes volver a sortear hasta anotar el primer resultado.',
      'Para anotar, toca al ganador de cada pelea; el podio aparece solo. Con el ícono de pantalla completa muestras la llave en un televisor o proyector.',
    ],
    more: { text: 'abrir los torneos', menu: 'Herramientas', to: '/app/herramientas#torneos' },
  },
  {
    id: 'planes',
    title: 'Planes e inscripciones',
    summary: 'Lo que ofreces y quién está inscrito en qué.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Contabilidad → Planes**, toca **Nuevo plan**: nombre, precio, ciclo de cobro y, si quieres, el arte marcial.',
      'Tus alumnos ven los planes en **Pagos y planes** y los contratan ahí. El plan se activa cuando confirmas el pago.',
      'Para inscribir tú a un alumno, en **Contabilidad → Inscripciones** toca **Matricular alumno**.',
      'En **Contabilidad → Códigos de descuento** creas códigos para un pago o para todo el plan.',
    ],
    more: { text: 'ver tus planes', menu: 'Contabilidad', to: '/app/contabilidad#planes' },
  },
  {
    id: 'landing',
    title: 'Tu página y clases de prueba',
    summary: 'Una página pública para que te encuentren y agenden una clase gratis.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Landing page**, elige colores y fotos y revisa cómo se ve.',
      'En **Ajustes → Agendamiento**, elige qué clases se pueden agendar como prueba gratis y con cuánta anticipación.',
      'Las reservas aparecen en **Escuelas → Asistencia**, en la tarjeta de esa clase y ese día.',
      'Desde la página, los alumnos también pueden crear su cuenta, que luego apruebas en **Tareas**.',
    ],
    more: { text: 'editar tu página', menu: 'Ajustes', to: '/app/ajustes#landing' },
  },
  {
    id: 'escuela',
    title: 'Ajustes de la escuela',
    summary: 'Datos, artes marciales, cinturones, skills y exportar.',
    audience: 'equipo',
    roles: SETUP,
    steps: [
      'En **Ajustes → Datos de la escuela**: logo, dirección, contacto y matrícula.',
      'En **Ajustes → Artes marciales**: las artes que enseñas y sus cinturones, de adultos y kids.',
      'En **Ajustes → Catálogos**: las skills que suben tus alumnos al asistir y las insignias que puedes otorgar.',
      'En **Ajustes → Exportar datos** descargas tus datos en CSV para Excel o Sheets.',
    ],
    more: { text: 'ver los datos de tu escuela', menu: 'Ajustes', to: '/app/ajustes#escuela' },
  },
  {
    id: 'suscripcion',
    title: 'Tu suscripción',
    summary: 'Cómo sigues usando Código Marcial después de la prueba.',
    audience: 'equipo',
    roles: ['ceo'],
    steps: [
      'La prueba dura 14 días, con todas las funciones y sin tarjeta.',
      'En **Ajustes → Mi suscripción** ves tu plan y los datos para pagar por transferencia.',
      'Después de transferir, avisa desde ahí mismo y lo confirmamos.',
    ],
    more: { text: 'ver tu suscripción', menu: 'Ajustes', to: '/app/ajustes#suscripcion' },
  },
  // Students (and guardians)
  {
    id: 'alumno-primeros-pasos',
    title: 'Primeros pasos',
    summary: 'Lo primero al entrar: tu firma, tu ficha, tu asistencia y tu plan.',
    audience: 'alumno',
    tour: true,
    steps: [
      'Si en **Inicio** aparece **Falta firmar el consentimiento informado**, toca **Leer y firmar**. Es lo primero que te pide tu escuela.',
      'En **Ajustes → Mi ficha de alumno**, completa tu teléfono, tu fecha de nacimiento y tu contacto de emergencia.',
      'Cuando vayas a clase, marca tu asistencia en **Inicio** o escanea el QR de la sala.',
      'En **Pagos y planes**, elige tu plan y paga lo pendiente.',
    ],
    more: { text: 'ver tu día', menu: 'Inicio', to: '/app/inicio' },
  },
  {
    id: 'alumno-asistencia',
    title: 'Marcar asistencia',
    summary: 'Marca tus clases y suma XP.',
    audience: 'alumno',
    steps: [
      'En **Inicio**, toca **Marcar** en la clase de hoy. También puedes escanear el QR de la sala.',
      'Tu asistencia queda **Por aprobar** hasta que tu escuela la confirma.',
      'Cada clase confirmada suma XP a tu nivel y a las skills de esa clase.',
      'Si tu escuela tiene **preguntas de la clase**, respóndelas al marcar (o después con **Responder**): si tu profesor las aprueba, sumas 10 XP más.',
      'Tu historial completo está en **Asistencia**.',
    ],
    more: { text: 'ver tu asistencia', menu: 'Asistencia', to: '/app/asistencia' },
  },
  {
    id: 'alumno-qr',
    title: 'Check-in con QR',
    summary: 'Escanea el QR de la sala y queda marcada tu clase.',
    audience: 'alumno',
    steps: [
      'Escanea con la cámara de tu celular el QR que tu escuela pegó en la sala.',
      'Funciona con tu clase de hoy, desde 1 hora antes de que empiece hasta que termina.',
      'Si el teléfono pregunta, permite usar tu ubicación: si estás en la escuela, queda confirmada al instante. Solo se guarda a qué distancia estabas, nunca dónde.',
      'Si no se puede saber tu ubicación, queda **Por aprobar** y tu escuela la revisa.',
      'Si en tu cuenta están también tus hijos, eliges a quién marcas.',
    ],
    more: { text: 'ver tu asistencia', menu: 'Asistencia', to: '/app/asistencia' },
  },
  {
    id: 'alumno-nivel',
    title: 'Nivel, skills y logros',
    summary: 'Cómo subes de nivel y dónde ves tu progreso.',
    audience: 'alumno',
    steps: [
      'Cada asistencia que tu escuela confirma suma XP. Tu nivel está arriba en **Inicio**.',
      'Las skills de cada clase (por ejemplo Gi, NoGi o Guardia) también suben con cada clase confirmada.',
      'Tus cinturones los registra tu escuela y aparecen en **Inicio → Mis cinturones**.',
      'En **Inicio → Logros** están tus hitos, graduaciones, torneos e insignias.',
      'Con **Registrar torneo** agregas un resultado. Tu escuela lo revisa y, al aprobarlo, aparece en tus logros y en tu perfil público.',
    ],
    more: { text: 'ver tu progreso', menu: 'Inicio', to: '/app/inicio' },
  },
  {
    id: 'alumno-pagos',
    title: 'Pagar y contratar planes',
    summary: 'Elige tu plan y avísale a tu escuela cuando pagues.',
    audience: 'alumno',
    steps: [
      'En **Pagos y planes**, elige un plan y contrátalo.',
      'Paga por transferencia (los datos aparecen al pagar) o en efectivo en la escuela.',
      '¿No te alcanza todo ahora? Activa **Pagar solo una parte**, escribe cuánto pagas y el resto queda para después.',
      'Después toca **Ya pagué**. Cuando tu escuela lo confirma, queda pagado (✓✓) y tu plan se activa.',
    ],
    more: { text: 'ver tus pagos', menu: 'Pagos y planes', to: '/app/pagos' },
  },
  {
    id: 'alumno-consentimiento',
    title: 'Consentimiento informado',
    summary: 'Qué firmas, cómo se firma y cuándo te lo vuelven a pedir.',
    audience: 'alumno',
    steps: [
      'Son los documentos que define tu escuela, por ejemplo la asunción de riesgos y la declaración de salud.',
      'En **Inicio**, toca **Leer y firmar**. Si antes te pide completar la ficha, agrega tu fecha de nacimiento en **Ajustes → Mi ficha de alumno**.',
      'Lee cada documento, acepta los obligatorios, deja tu RUT y un contacto de emergencia, y firma con el dedo o el mouse, o escribiendo tu nombre.',
      'Si eres menor de edad, lo firma tu madre, padre o representante legal.',
      'Si tu escuela cambia un documento, vuelve a aparecer en **Inicio** para que lo firmes de nuevo.',
    ],
    more: { text: 'firmar', menu: 'Inicio', to: '/app/inicio' },
  },
  {
    id: 'alumno-tienda',
    title: 'Comprar en la tienda',
    summary: 'Pide productos de tu escuela y págalos desde la app.',
    audience: 'alumno',
    steps: [
      'En **Tienda**, elige la talla o variante y toca **Agregar**.',
      'Toca **Ver carrito** y luego **Comprar**: tu pedido queda reservado y se abre el pago.',
      'Paga por transferencia o en efectivo y avisa con **Ya pagué**. Puedes pagar en partes.',
      'Retira tus productos en la escuela. En **Mis pedidos** ves si está por pagar, pagado o entregado.',
    ],
    more: { text: 'ver la tienda', menu: 'Tienda', to: '/app/tienda' },
  },
  {
    id: 'alumno-asistente',
    title: 'El asistente',
    summary: 'Pregunta lo que necesites sobre tus clases y tus pagos.',
    audience: 'alumno',
    steps: [
      'Toca el globo del robot (en el celular, justo arriba del botón del menú) o escribe en **Pregúntale al asistente** en **Inicio**.',
      'Pregúntale en tus palabras: ¿Cuánto debo? ¿Cuántas clases llevo este mes? ¿Cuál es el horario?',
      'Solo ve tus datos (y los de tus hijos, si eres apoderado) y por ahora no cambia nada.',
      'Si preguntas cómo se hace algo, te lo explica y te ofrece **Llévame a** la sección.',
    ],
    more: { text: 'ir al inicio', menu: 'Inicio', to: '/app/inicio' },
  },
  {
    id: 'alumno-perfil',
    title: 'Tu perfil',
    summary: 'Tu foto, tu ficha y tu página pública.',
    audience: 'alumno',
    steps: [
      'En **Ajustes → Perfil**, cambia tu foto y tu nombre.',
      'En **Ajustes → Mi ficha de alumno**, mantén al día tu contacto, tu contacto de emergencia y tu salud.',
      'En **Ajustes → Mi perfil público**, decides si se publica tu página con tu cinturón, tu nivel y tus skills. Nunca muestra tu RUT ni tus datos de contacto.',
    ],
    more: { text: 'ver tu perfil público', menu: 'Ajustes', to: '/app/ajustes#perfil-publico' },
  },
  {
    id: 'alumno-hijos',
    title: 'Apoderados',
    summary: 'Sigue a tus hijos desde tu misma cuenta.',
    audience: 'alumno',
    steps: [
      'En **Ajustes → Mis hijos**, agrega a tu hijo. La escuela aprueba la solicitud.',
      'Arriba aparece **Viendo** para cambiar entre tú y cada hijo.',
      'Mientras ves a un hijo, puedes marcar su asistencia y pagar sus planes.',
      'Cuando tenga edad, genera un código para entregarle su propia cuenta.',
    ],
    more: { text: 'ver a tus hijos', menu: 'Ajustes', to: '/app/ajustes#hijos' },
  },
  {
    id: 'alumno-cuenta',
    title: 'Tu cuenta y seguridad',
    summary: 'Contraseña, verificación en dos pasos, tema y cerrar sesión.',
    audience: 'alumno',
    steps: [
      'En **Ajustes → Contraseña**, cambias la contraseña con que ingresas.',
      'En **Ajustes → Verificación en dos pasos**, sumas un código de una app de tu celular además de tu contraseña.',
      'El ícono de sol o luna cambia entre el modo claro y el oscuro. En el celular está dentro del menú.',
      'Para salir, en el celular abre el menú y toca **Salir**. En el computador, usa el ícono junto a tu nombre.',
    ],
    more: { text: 'proteger tu cuenta', menu: 'Ajustes', to: '/app/ajustes#seguridad' },
  },
]

export const FAQS: Faq[] = [
  { audience: 'equipo', roles: ['ceo'], q: '¿Cuánto dura la prueba y qué pasa después?', a: 'La prueba dura 14 días, con todo incluido y sin tarjeta. Después eliges tu plan y pagas por transferencia desde Ajustes → Mi suscripción. Si no sigues, no se te cobra nada.' },
  { audience: 'equipo', q: '¿Cómo entran mis alumnos a su portal?', a: 'Hay dos caminos: se registran desde tu página pública y los apruebas en Tareas, o tú les creas el acceso desde su ficha, en «Cuenta y vínculos».' },
  { audience: 'equipo', q: '¿Qué diferencia hay entre Administrador y Usuario?', a: 'El Administrador gestiona todo en la escuela: equipo, planes, pagos y ajustes. El Usuario trabaja con alumnos, clases, asistencia y las Herramientas (temporizador y torneos).' },
  { audience: 'equipo', roles: ['ceo'], q: '¿Puedo tener más de una escuela?', a: 'Sí. En Escuelas toca «Nueva escuela». La escuela activa se cambia arriba a la izquierda, bajo su nombre.' },
  { audience: 'equipo', q: '¿Cómo me pagan mis alumnos?', a: 'Por transferencia o en efectivo. Ellos avisan con «Ya pagué» y tú lo apruebas en Tareas. Tus datos de transferencia se configuran en Ajustes → Pasarela de pago.' },
  { audience: 'equipo', q: '¿Por qué una asistencia queda «Por aprobar»?', a: 'Porque la marcó el alumno desde su portal, o con el QR estando lejos de la escuela. Al aprobarla suma XP a su nivel y a sus skills.' },
  { audience: 'equipo', q: '¿Cómo suman XP las preguntas de la clase?', a: 'El alumno responde las preguntas de Ajustes → Preguntas de la clase al marcar su asistencia. Si un profesor aprueba las respuestas en Tareas, suma 10 XP más por esa clase, una vez por clase.' },
  { audience: 'equipo', q: '¿Los invitados de un torneo quedan como alumnos?', a: 'No. Un invitado existe solo dentro de ese torneo: no aparece en Miembros ni recibe correos. Si después se inscribe, créalo como alumno.' },
  { audience: 'equipo', q: '¿Puedo cambiar las reglas de un torneo después de sortear?', a: 'Sí. Si cambias quién está en una categoría, el sorteo avisa que la lista cambió. Mientras no haya resultados puedes volver a sortear; con resultados, primero toca «Borrar sorteo».' },
  { audience: 'equipo', q: '¿Puedo sacar mis datos?', a: 'Sí. En Ajustes → Exportar datos descargas alumnos, pagos y más en archivos CSV para Excel o Sheets.' },
  { audience: 'equipo', roles: ['ceo', 'admin'], q: '¿Cómo vuelvo a ver el recorrido guiado?', a: 'Aquí mismo, en Tutoriales → Primeros pasos → «Ver el recorrido guiado».' },
  { audience: 'alumno', q: '¿Por qué mi asistencia dice «Por aprobar»?', a: 'Tu escuela confirma cada asistencia que marcas. Cuando la confirma, suma XP a tu nivel y a tus skills.' },
  { audience: 'equipo', q: '¿Puedo recibir un pago en partes?', a: 'Sí. Abre el pago y toca «Registrar abono»: cada abono puede ser por transferencia o en efectivo. Los alumnos también pueden avisar un abono con «Pagar solo una parte». Cuando los abonos suman el total, el pago queda pagado.' },
  { audience: 'equipo', q: '¿Las ventas de la tienda entran a la contabilidad?', a: 'Sí. Cada pedido es un pago de tipo Tienda: suma en «Recaudado» cuando se paga y aparece en Contabilidad → Pagos. Las compras de mercadería que registras con «Reponer stock» quedan en Egresos.' },
  { audience: 'alumno', q: '¿Puedo cancelar un pedido de la tienda?', a: 'Sí, mientras no hayas pagado nada ni lo hayas retirado: en Tienda → Mis pedidos toca «Cancelar». Si ya pagaste, habla con tu escuela.' },
  { audience: 'alumno', q: '¿Puedo pagar en partes?', a: 'Sí. Al pagar, activa «Pagar solo una parte» y escribe cuánto pagas. Tu escuela confirma cada abono y ves cuánto te falta en Pagos y planes.' },
  { audience: 'alumno', q: '¿Cómo gano XP extra con las preguntas de la clase?', a: 'Al marcar tu asistencia te aparecen las preguntas de tu escuela. Respóndelas con tus palabras (puedes hacerlo hasta 7 días después). Si tu profesor aprueba las respuestas, sumas 10 XP más por esa clase.' },
  { audience: 'alumno', q: '¿Cómo pago mi plan?', a: 'En Pagos y planes: paga por transferencia o en efectivo y toca «Ya pagué». Cuando tu escuela lo confirma, queda pagado.' },
  { audience: 'alumno', q: '¿Qué ve la gente en mi perfil público?', a: 'Tu nombre (nombre y primer apellido), tu cinturón, tu nivel y tus skills, y solo si decides publicarlo. Nunca tu RUT, tu contacto ni tu dirección.' },
  { audience: 'alumno', q: '¿Qué es el consentimiento informado y por qué lo firmo?', a: 'Son los documentos con que tu escuela te informa los riesgos de entrenar y registra tu salud y tu contacto de emergencia. Tu escuela lo necesita para que sigas entrenando.' },
  { audience: 'alumno', q: '¿Quién ve mis datos de salud y de emergencia?', a: 'Tú, tu apoderado si eres menor de edad y el equipo de tu escuela, para cuidarte si pasa algo en clase. Nunca aparecen en tu perfil público.' },
  { audience: 'alumno', q: 'Se me pasó marcar una clase, ¿puedo hacerlo después?', a: 'Sí, hasta 7 días después, desde Inicio o Asistencia. Queda por aprobar hasta que tu escuela la confirma.' },
  { audience: 'alumno', q: '¿Cómo subo de cinturón?', a: 'Tu escuela registra tus graduaciones. Cuando lo hace, tu cinturón nuevo aparece en Inicio → Mis cinturones y en tus logros.' },
  { audience: 'alumno', q: 'Entreno en más de una escuela, ¿cómo las veo?', a: 'En Inicio, toca el nombre de la escuela para cambiar de una a otra, o elige «Todas mis escuelas» para ver tu nivel en todas juntas.' },
  { audience: 'alumno', q: '¿Por qué no veo planes en Pagos y planes?', a: 'Tu escuela todavía no publica planes. Cuando lo haga, aparecerán ahí para que elijas uno.' },
  { audience: 'alumno', q: '¿Cómo vuelvo a ver el recorrido guiado?', a: 'Aquí mismo, en Tutoriales → Primeros pasos → «Ver el recorrido guiado».' },
  { audience: 'todos', q: '¿Qué puede hacer el asistente?', a: 'Responde preguntas sobre tu escuela con los datos que tú ya puedes ver (por ejemplo, quién tiene pagos vencidos o quién no viene hace semanas), arma informes que puedes descargar en CSV y explica cómo se usa la app. Por ahora solo consulta: no cambia nada. Lo abres con el globo de la cabeza de robot con cinta: en computador puedes arrastrarlo donde te acomode, y en el celular está justo arriba del botón del menú. Usa inteligencia artificial de Anthropic, que recibe tu pregunta y los datos necesarios para responderla, sin usarlos para entrenar; revisa las cifras importantes en su menú.' },
  { audience: 'todos', q: '¿Olvidé mi contraseña, qué hago?', a: 'En la pantalla de ingreso toca «¿Olvidaste tu contraseña?» y te llega un enlace para crear una nueva. Si ya entraste, la cambias en Ajustes → Contraseña.' },
  { audience: 'todos', q: '¿Cómo protejo mi cuenta?', a: 'Activa la verificación en dos pasos en Ajustes: además de tu contraseña, te pedirá un código de una app en tu celular.' },
]

const audienceOf = (role: AppRole) => (role === 'alumno' ? 'alumno' : 'equipo')
const allowed = (roles: AppRole[] | undefined, role: AppRole) => !roles || roles.includes(role)

/** The help one role sees. */
export function helpFor(role: AppRole | null): { tutorials: Tutorial[]; faqs: Faq[] } {
  if (!role) return { tutorials: [], faqs: [] }
  const a = audienceOf(role)
  return {
    tutorials: TUTORIALS.filter((t) => t.audience === a && allowed(t.roles, role)),
    faqs: FAQS.filter((f) => (f.audience === a || f.audience === 'todos') && allowed(f.roles, role)),
  }
}

/** "Toca **Nueva clase**" → plain and bold parts. */
export function richParts(s: string): { text: string; strong: boolean }[] {
  return s.split('**').map((text, i) => ({ text, strong: i % 2 === 1 })).filter((p) => p.text)
}

// Builds the assistant's knowledge from Ajustes → Ayuda (src/modules/ayuda/content.ts). Run `npm run assistant:knowledge`
// to regenerate knowledge.ts; lib.test.ts fails when it is out of date.
type Tut = { title: string; summary: string; audience: string; roles?: string[]; steps: string[]; more?: { menu: string } }
type Faq = { q: string; a: string; audience: string; roles?: string[] }
const plain = (s: string) => s.replace(/\*\*(.+?)\*\*/g, '«$1»')
export function buildKnowledge(tutorials: Tut[], faqs: Faq[]): { equipo: string; alumno: string } {
  const one = (aud: 'equipo' | 'alumno') => [
    '## Tutoriales',
    ...tutorials.filter((t) => t.audience === aud).map((t) => [
      `### ${t.title}${t.roles?.length ? ` (solo ${t.roles.map((r) => (r === 'ceo' ? 'dueño' : r === 'admin' ? 'administrador' : r)).join(' y ')})` : ''}`,
      t.summary, ...t.steps.map((s, i) => `${i + 1}. ${plain(s)}`), ...(t.more ? [`Menú: ${t.more.menu}`] : []),
    ].join('\n')),
    '## Preguntas frecuentes',
    ...faqs.filter((f) => f.audience === aud || f.audience === 'todos').map((f) => `- ${f.q} ${plain(f.a)}`),
  ].join('\n\n')
  return { equipo: one('equipo'), alumno: one('alumno') }
}


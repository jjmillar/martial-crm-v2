# Marca: Código Marcial

## Request
- 2026-12-28 literal: "quiero darle la marca al crm. El nombre será "Código Marcial". Quiero además quiero que me agas
  unas muestras de un logo que salga un codigo y que tenga alguna relacion marcial en el. Como la gama de colores que
  parezcan un cinturon negro de bjj"
- After three rounds of samples, literal: "me gusto el normal, dejemos ese y actualiza el martial crm con los cambios
  de nombre y todo eso" (chosen: `</>` with rounded strokes, even spacing, the slash a black belt with its red bar,
  no degree stripes, no dot, normal weight 11 on a 124×100 grid).

## Specs
- S1 Every name the user sees says "Código Marcial": app title and page titles, wordmark, footers, legal texts,
  hints, Ayuda (and the assistant's knowledge), the assistant's rules, the emails (layout, test email, auth templates
  and their subjects), the QR poster, PDF producer, 2FA factor name.
- S2 The wordmark mark is the chosen `</>`: strokes in the text colour (works in dark and light), the belt's bar in
  #C8102E. The favicon is the same mark on an ivory tile (#F4F0E8), slightly heavier for 16 px.
- S3 Not renamed (identifiers, not names): repo, Netlify/Supabase ids and URLs, CORS origins, the reserved
  `plataforma.martialcrm.invalid` login domain (stored in existing accounts), `mcrm.*` storage keys, applied migrations,
  historical audit docs.
- S4 A guard test fails if "Martial CRM" comes back in user-facing source.

## Tasks
- [x] **T1 Name + mark.** Guard test + Wordmark test first (RED), then rename and new mark/favicon (GREEN).
  - UI: impeccable (craft-floor)
- [x] **T2 QA.** Mocked screenshots 390/1440 dark/light: sidebar wordmark, landing, footer; favicon.

## Log
- T1: Wordmark.test.tsx first (name, accessible name, belt bar in #C8102E) plus a brand guard over app/, src/, public/, supabase/functions, supabase/templates and config.toml; RED observed (old mark, 50 files with the old name) → GREEN after the rename and the new CodeMark/favicon. Assistant knowledge regenerated.
- T2: mocked screenshots landing 1440, login 390, app 1440, dark/light, favicon. Fix from the shots: on phones the login wordmark lost its gap because the touch-target rule `.auth a { display: inline-block }` beat `.wordmark` (pre-existing); `.auth a.wordmark` keeps it inline-flex.

## 2026-12-28 · Firma negra en tema claro
- Pedido: "el logo de codigo marcial en la version de tema claro debería ser negro y no gris".
- RED (observado): captura app-1440-light → la firma del menú lateral usa --muted + opacidad 0.75 (gris).
- Cambio: en `:root[data-theme='light']`, `.sidebar__crm .wordmark` usa --text y opacidad 1. Tema oscuro sin cambios.
- GREEN: captura de nuevo en claro y oscuro.

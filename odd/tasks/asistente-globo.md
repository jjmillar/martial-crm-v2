# Asistente en un globo flotante

## Request
- 2026-12-28 literal: "quiero que el asistente este en un globo flotante, en desktop que se pueda mover de aqui para
  alla, y en mobile, que salga arriba del globo del menu. Que el logo del asistente tenga un logo tipo asistente
  virtual, algo como el logo de anthropic."

## Specs
- S1 Desktop (> 760 px): a round floating bubble, bottom-right by default, that can be dragged anywhere inside the
  window; released, it stays there (remembered per device, as fractions of the window so it survives resizes).
  A tap/click opens the assistant pop-up; a drag never opens it.
- S2 Mobile (≤ 760 px): the bubble sits right above the floating menu button and moves with it; the menu's band
  leaves room for it at the top. The menu button keeps its own drag behaviour.
- S3 Mark: an original "virtual assistant" sparkle drawn as SVG (not Anthropic's trademark), white on the accent
  fill, so it reads apart from the menu button.
- S4 The bubble replaces the sidebar and mobile-menu "Asistente" entries; the Inicio / portal ask bar stays.
- S5 Accessible: a real button named "Abrir asistente", focus ring, reduced motion respected.

## Tasks
- [x] **T1 Bubble.** `bubble.ts` (place ↔ coordinates, clamping, stored place) + `AssistantBubble` (drag, tap opens)
  + mark; mobile stacking in `MobileMenu`; remove the old entries.
  - UI: impeccable (craft-floor)
- [x] **T2 QA.** Mocked screenshots 390/1440, dark/light: default spot, dragged spot, stacked on mobile, open pop-up.

## Log
- T1: bubble.test.ts + AssistantBubble.test.tsx first, RED observed (modules missing) → GREEN (jsdom needed a PointerEvent polyfill in the test). Mobile: the bubble rides 68 px above the menu button and the menu's band starts 68 px lower. Sidebar and sheet "Asistente" entries removed; Ayuda FAQ says where the bubble is (knowledge regenerated).
- T2: mocked screenshots 390/1440 dark/light: default spots, dragged spot kept after reload, mobile stack follows the dragged menu button, pop-up opens from the bubble. Fix from the shots: the sparkle was too small (26 → 30 px, larger star).
- 2026-12-28 follow-up, literal: "Cuando hago el click, para hacer el drag en desktop, la burbuja se mueve mucho y despues se quea quieta… arreglalo para que no se mueva cuando uno hace click. Además, mejora un poco el logo del asistente… le falta un poquito de amor marcial".
  - RED observed with a frame-by-frame probe (Playwright, rAF): pressing moved the bubble from x=1368 to 1314 (−54 px) and dragging overshot to 1471, because the individual `scale` property also scales the `transform: translate3d(...)` position. Fix: position with the `translate` property (applied outside `scale`); same fix on the mobile menu button, whose drag also eased behind the finger. GREEN: pressing now stays within 1 px (centre-scaled only).
  - Mark: belt-on-the-star variants lost the silhouette at 56 px; chosen: the bubble wears a black belt with knot and tails across its lower part, sparkle untouched above (full-bubble SVG on a 56 grid, knot outlined in the bubble colour).
- 2026-12-28 follow-up, literal: "quiero que el logo del asistente sea algun tipo de logo de un bot". Three bots shown on the canvas; chosen literal "me gusto el 3" (bot with a headband), then "Que solo salg su cabeza, y que esta parezca de un robot. Ahora parece un lego."
  - Mark.test.tsx first, RED observed (no head/eyes/band in the old sparkle) → GREEN with a robot head only: antenna, bolted ears, LED eyes and grille mouth in the button colour, black headband tied at the side; on hover the tails flick. Ayuda FAQ text and assistant knowledge updated. Screenshots 390/1440, dark/light and hover checked.
- 2026-12-28 follow-up, literal: "quiero que cuando se abra el menu del asistente, este igual salga ahi como que el es el que habla".
  - AssistantDialog test first, RED observed (no `.asst-avatar` anywhere) → GREEN: `AssistantAvatar` (robot head on the accent disc) beside the title, the greeting, every answer and the "Buscando…" wait; the person's questions stay as plain bubbles on the right. Screenshots 390/1440, dark/light: empty, waiting and answered.
- 2026-12-28 follow-up, literal: "redundan dos cabezas. Haz coomo que el bot dice todo eso dentro de un globo de conversacion y que solo salga un robot".
  - Test updated first, RED observed (head still in the title, no `.asst__say`) → GREEN: no head in the title; the greeting (now also saying it only reads data) is the robot's speech bubble, and every answer's text and the wait go in the same bubble (corner pointing at the robot); reports and links follow under the bubble. Screenshots 390/1440, dark/light: empty, waiting and answered.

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

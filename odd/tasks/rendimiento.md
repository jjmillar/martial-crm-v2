# Rendimiento: cargas lentas y animaciones con lag (2026-12-12)

User request: "hace una auditoría de el performance de absolutamente todas las opciones y animaciones… hay momentos que carga lento, o que alguna transiciones/animaciones se ven mal, como con lag".

## Measurement (before)
Production build (`next start`), phone profile: 390 px @2x, CPU 4× slower, 120 ms per request, realistic volume generated
from the DB types (150 students, 500 payments, 1500 attendance, 250 sessions…). Scripts in the session scratchpad
(`perf/perf.mjs`, `perf/profile.mjs`, `perf/mock.mjs`). Frames, long tasks, request waves, DOM size per route and per
interaction; source-mapped CPU profiles.

Findings (admin, phone):
- Navigating blocks the main thread 0.6–0.9 s (long tasks up to ~0.5 s): the page can't respond and its entrance animation stutters.
- **#1 `todayIso()` / `santiagoDate()`** builds a new `Intl.DateTimeFormat` with a time zone on every call (53 call
  sites, some per row): ~0.9 s of CPU on Contabilidad / Pagos, ~0.25 s on Inicio.
- **#2 List motion (auto-animate) in Ajustes**: ~0.55 s measuring the children of every form/list on mount, almost all inside closed accordions nobody sees.
- **#3 Tareas → Clases sin asistencia** renders every class (~100 when a school doesn't take attendance yet, ~3000 DOM
  nodes): opening "Tomar asistencia" drops frames for ~0.3 s and closing ~0.17 s.
- **#4 Opening the app** asks for the profile/CEO/owner/operator twice (getSession + INITIAL_SESSION race).
- Measured and ruled out: accordion height animation (≤ 33 ms frames), backdrop blur on pop-ups, `:has()` rules (small gain only).

## Tasks
- [x] T1 `todayIso`/`santiagoDate` reuse one formatter. Test: a spy on `Intl.DateTimeFormat` sees no construction per call.
- [x] T2 Clases sin asistencia shows 10 + "Mostrar más" (docs/ui-standards.md lists rule). Test: 25 sessions → 10 rows + button.
- [x] T3 Motion: containers inside a closed `<details>` are wired only when it opens. Test with autoAnimate mocked.
- [x] T4 Auth: one profile/role lookup per user even when getSession and INITIAL_SESSION both fire. Test with the supabase client mocked.
- [ ] T5 Measure again (same scripts) + visual check (impeccable optimize), build, PR.

## Log
- T1: dates.test RED (spy saw a new Intl.DateTimeFormat per call; then santiagoHHMM missing) → GREEN 8/8. One cached formatter for the date and one for HH:MM, reused in asistencia/api (classStarted, nowHHMM), AsistenciaPage and CalendarioPage. Suite 200/200.
- T2: ClasesSinAsistencia.test RED (25 rows rendered) → GREEN: 10 + ShowMore ("Cargar más clases", +10), kept per session (useShowMore 'tareas.sinasistencia').
- T3: motion.test RED (lists inside a closed <details> wired at once) → GREEN: they wait for the accordion's first "toggle" open, including ones rendered later inside it.
- T4: auth.test RED (is_ceo ×2) → GREEN: the INITIAL_SESSION event no longer repeats the lookup getSession() already does (a first try that shared an in-flight lookup didn't cover the sequential case and was dropped).

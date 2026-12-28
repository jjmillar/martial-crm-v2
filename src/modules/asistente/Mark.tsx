// The assistant's mark (odd/tasks/asistente-globo.md S3): an original sparkle (a large four-point star and a small one)
// with a black belt tied across the lower part of the bubble, the martial touch. Drawn for Código Marcial on a 56 grid so
// it fills the round button; the button's own background shows through (hover tint keeps working). Not Anthropic's logo.
export function AssistantMark() {
  return (
    <svg className="asst-mark" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
      <path className="asst-mark__star" d="M26 8C28.2 18.8 28.2 18.8 39 21 28.2 23.2 28.2 23.2 26 34 23.8 23.2 23.8 23.2 13 21 23.8 18.8 23.8 18.8 26 8Z" />
      <path className="asst-mark__mini" d="M38 7.4C38.8 11.2 38.8 11.2 42.6 12 38.8 12.8 38.8 12.8 38 16.6 37.2 12.8 37.2 12.8 33.4 12 37.2 11.2 37.2 11.2 38 7.4Z" />
      <rect className="asst-mark__belt" x="0" y="36" width="56" height="5.5" />
      <path className="asst-mark__stitch" d="M0 37.8H56" />
      <rect className="asst-mark__knot" x="24.5" y="34.8" width="7" height="7.9" rx="1.6" />
      <path className="asst-mark__knot" d="M25.6 42.1 21.8 50.5 25 51.3 27.6 42.7ZM30.4 42.1 34.2 50.5 31 51.3 28.4 42.7Z" />
    </svg>
  )
}

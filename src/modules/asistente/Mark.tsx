// The assistant's mark (odd/tasks/asistente-globo.md S3): an original sparkle (one large four-point star and a small
// one), filled with currentColor. Drawn for Martial CRM; it is not Anthropic's logo.
export function AssistantMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true" focusable="false" fill="currentColor">
      <path d="M10.5 5.5c.6 4.6 3.4 7.4 8 8-4.6.6-7.4 3.4-8 8-.6-4.6-3.4-7.4-8-8 4.6-.6 7.4-3.4 8-8z" />
      <path d="M19 1.5c.3 2.2 1.3 3.2 3.5 3.5-2.2.3-3.2 1.3-3.5 3.5-.3-2.2-1.3-3.2-3.5-3.5 2.2-.3 3.2-1.3 3.5-3.5z" />
    </svg>
  )
}

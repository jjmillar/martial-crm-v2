// The assistant's mark (odd/tasks/asistente-globo.md S3): a fighter robot's head (antenna, bolted ears, LED eyes and a
// grille mouth) with a black headband tied at the side, the martial touch. Drawn on a 56 grid so it fills the round
// button; eyes and mouth take the button's own colour (so the hover tint reaches them). Original drawing.
export function AssistantMark() {
  return (
    <svg className="asst-mark" viewBox="0 0 56 56" aria-hidden="true" focusable="false">
      <path className="asst-mark__antenna" d="M28 20V13.5" />
      <circle className="asst-mark__head" cx="28" cy="12" r="2.7" />
      <rect className="asst-mark__head" x="8" y="31" width="4.5" height="9" rx="1.6" />
      <rect className="asst-mark__head" x="43.5" y="31" width="4.5" height="9" rx="1.6" />
      <rect className="asst-mark__head" x="12" y="20" width="32" height="26" rx="6" />
      <rect className="asst-mark__band" x="12" y="23.5" width="32" height="5" />
      <path className="asst-mark__tails" d="M44 24.2 51 20.5 52.4 23.3 45 27ZM44 26.2 50.6 29.4 49.3 32.2 43.4 28.6Z" />
      <rect className="asst-mark__eye" x="17.5" y="31" width="7" height="6" rx="2" />
      <rect className="asst-mark__eye" x="31.5" y="31" width="7" height="6" rx="2" />
      <rect className="asst-mark__eye" x="21" y="40" width="14" height="3" rx="1.5" />
      <path className="asst-mark__grille" d="M25.7 40V43M30.3 40V43" />
    </svg>
  )
}

/** The robot as the one talking inside the pop-up: its head on the accent disc, decorative (the text speaks). */
export function AssistantAvatar({ size = 'sm' }: { size?: 'sm' | 'lg' }) {
  return (
    <span className={`asst-avatar asst-avatar--${size}`}>
      <AssistantMark />
    </span>
  )
}

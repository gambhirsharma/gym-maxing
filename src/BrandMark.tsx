/** The hex rank-up mark, drawn inline so it follows the app theme (idle, secondary, primary). */
export function BrandMark({ size = 30, className }: { size?: number; className?: string }) {
  return (
    <svg className={className} viewBox="8 4 84 92" width={size} height={(size * 92) / 84} aria-hidden>
      <polygon points="50,12 83,31 83,69 50,88 17,69 17,31" fill="none" stroke="var(--line-strong)" strokeWidth={6} strokeLinejoin="round" />
      <g fill="none" strokeWidth={9} strokeLinecap="round" strokeLinejoin="round">
        <polyline points="33,72 50,56 67,72" stroke="var(--line-strong)" />
        <polyline points="33,58 50,42 67,58" stroke="var(--sage)" />
        <polyline points="33,44 50,28 67,44" stroke="var(--copper)" />
      </g>
    </svg>
  )
}

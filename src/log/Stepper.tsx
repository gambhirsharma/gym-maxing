import { useState } from 'react'
import { Minus, Plus } from '@phosphor-icons/react'

/** A number with − and + buttons that can also be typed. */
export function Stepper(props: {
  label: string
  value: number | null
  display: string
  hint?: string
  onDec: () => void
  onInc: () => void
  onSet: (v: number | null) => void
}) {
  const [text, setText] = useState<string | null>(null)
  return (
    <div className="stepper">
      <span className="stepper-label">{props.label}</span>
      <div className="stepper-row">
        <button aria-label={`Less ${props.label}`} onClick={props.onDec}>
          <Minus size={16} aria-hidden />
        </button>
        <input
          inputMode="decimal"
          aria-label={props.label}
          value={text ?? props.display}
          onFocus={(e) => {
            setText(props.value == null ? '' : String(props.value))
            requestAnimationFrame(() => e.target.select())
          }}
          onChange={(e) => {
            setText(e.target.value)
            const n = parseFloat(e.target.value.replace(',', '.'))
            props.onSet(Number.isFinite(n) ? n : null)
          }}
          onBlur={() => setText(null)}
        />
        <button aria-label={`More ${props.label}`} onClick={props.onInc}>
          <Plus size={16} aria-hidden />
        </button>
      </div>
      {props.hint && <small className="muted stepper-hint">{props.hint}</small>}
    </div>
  )
}

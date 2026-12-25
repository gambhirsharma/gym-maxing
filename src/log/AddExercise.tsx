import { CaretDown, Plus } from '@phosphor-icons/react'
import { EXERCISES } from '../muscles'

const GROUP_ORDER = ['chest', 'back', 'shoulders', 'biceps', 'triceps', 'legs', 'core', 'cardio']

/** The exercise picker: a native select, grouped by muscle, without the ones already planned. */
export function AddExercise({ label = 'Add exercise', exclude, onAdd }: { label?: string; exclude: string[]; onAdd: (code: string) => void }) {
  return (
    <div className="add-wrap">
      <Plus className="icon" size={18} aria-hidden />
      <select className="add" aria-label={label} value="" onChange={(e) => e.target.value && onAdd(e.target.value)}>
        <option value="">{label}</option>
        {GROUP_ORDER.map((g) => (
          <optgroup key={g} label={g[0].toUpperCase() + g.slice(1)}>
            {EXERCISES.filter((e) => e.group === g && !exclude.includes(e.code)).map((e) => (
              <option key={e.code} value={e.code}>
                {e.code} · {e.name_en}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <CaretDown className="icon" size={18} aria-hidden />
    </div>
  )
}

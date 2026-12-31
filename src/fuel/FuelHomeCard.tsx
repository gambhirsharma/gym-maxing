import { ForkKnife } from '@phosphor-icons/react'
import { formatClock } from './clock'
import { nextMeal, type FuelPlan } from './suggest'

export function FuelHomeCard({ plan, onOpen }: { plan: FuelPlan; onOpen: () => void }) {
  const meal = nextMeal(plan)
  return (
    <button type="button" className="fuel-home" onClick={onOpen}>
      <ForkKnife className="icon" size={20} aria-hidden />
      <span>
        <b>{plan.rest ? 'No gym today' : plan.headline}</b>
        <small>
          {plan.rest
            ? 'Set a time if you train anyway'
            : meal
              ? `${meal.when} · ${meal.carbs_g} g carbs · ${meal.protein_g} g protein`
              : plan.gymWhen ? `Gym at ${formatClock(plan.gymClock!)}` : 'Open fuel plan'}
        </small>
      </span>
    </button>
  )
}

import { Barbell, CalendarBlank, ForkKnife, House, User } from '@phosphor-icons/react'

export type TabId = 'home' | 'plan' | 'fuel' | 'workout' | 'profile'

const TABS: { id: TabId; label: string; icon: typeof House }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'plan', label: 'Plan', icon: CalendarBlank },
  { id: 'fuel', label: 'Fuel', icon: ForkKnife },
  { id: 'workout', label: 'Workout', icon: Barbell },
  { id: 'profile', label: 'Profile', icon: User },
]

/** Floating iOS-style bottom menu for phones. Desktop keeps the split plan layout instead. */
export function TabBar({ tab, onTab }: { tab: TabId; onTab: (tab: TabId) => void }) {
  return (
    <nav className="tabbar" aria-label="Main">
      {TABS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          className={tab === id ? 'active' : ''}
          aria-current={tab === id ? 'page' : undefined}
          onClick={() => onTab(id)}
        >
          <Icon className="icon" size={22} weight={tab === id ? 'fill' : 'bold'} aria-hidden />
          <span>{label}</span>
        </button>
      ))}
    </nav>
  )
}

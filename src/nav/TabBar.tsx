import { Barbell, CalendarBlank, ForkKnife, House, User } from '@phosphor-icons/react'

export type TabId = 'home' | 'plan' | 'workout' | 'food' | 'profile'

const TABS: { id: TabId; label: string; icon: typeof House }[] = [
  { id: 'home', label: 'Home', icon: House },
  { id: 'plan', label: 'Plan', icon: CalendarBlank },
  { id: 'workout', label: 'Workout', icon: Barbell },
  { id: 'food', label: 'Food', icon: ForkKnife },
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

import { useEffect, useMemo, useState } from 'react'
import { ArrowCounterClockwise, ForkKnife, Moon, Prohibit, X } from '@phosphor-icons/react'
import { loadProfile } from '../account/profile'
import { DateStrip } from '../log/DateStrip'
import { SyncBanner } from '../log/SyncBanner'
import { latestBodyWeight, normalizeBodyWeight } from '../log/bodyWeight'
import type { LoggedSet } from '../log/load'
import { localLatestWeight, type WorkoutStore } from '../log/store'
import { FoodPage } from '../food/FoodPage'
import { DayPhotos } from '../photos/DayPhotos'
import '../food/food.css'
import { DAYS, DAY_LABEL, dayIdOf, todayISO, type DayId, type Overrides, type WeekPlan } from '../plan'
import { formatClock, isClock, type Clock } from './clock'
import {
  dateOverride, gymTimeOn, withDateTime, withWeeklyTime, withoutDateTime, type FuelSchedule,
} from './schedule'
import { nextMeal, suggestFuel } from './suggest'
import './fuel.css'

type Props = {
  date: string
  onDate: (d: string) => void
  plan: WeekPlan
  overrides: Overrides
  schedule: FuelSchedule
  onSchedule: (next: FuelSchedule) => void
  store: WorkoutStore | null
  userId?: string
  signedIn: boolean
  onSignIn: () => void
  sets: LoggedSet[]
  onClose: () => void
  embedded?: boolean
}

export function FuelPage({ date, onDate, plan, overrides, schedule, onSchedule, store, userId, signedIn, onSignIn, sets, onClose, embedded }: Props) {
  const [weightKg, setWeightKg] = useState<number | null>(null)
  const [sessionMinutes, setSessionMinutes] = useState<number | null>(null)
  const [goal, setGoal] = useState<string | null>(null)
  const [now, setNow] = useState(() => new Date())
  const [pane, setPane] = useState<'meals' | 'calories'>('meals')
  const burnedKcal = sets
    .filter((s) => s.exercise_code.startsWith('G'))
    .reduce((sum, s) => sum + (s.calories ?? 0), 0)
  const today = todayISO()
  const gymClock = gymTimeOn(schedule, date)
  const weeklyClock = schedule.weekly[dayIdOf(date)]
  const overridden = dateOverride(schedule, date)

  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), 30_000)
    return () => clearInterval(t)
  }, [])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      if (document.querySelector('.session-sheet')) return
      onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  useEffect(() => {
    let alive = true
    Promise.all([
      store?.loadBodyWeights() ?? Promise.resolve({ rows: [], error: null }),
      userId ? loadProfile(userId) : Promise.resolve({ profile: null, error: null }),
      store?.kind === 'local' ? localLatestWeight() : Promise.resolve(null),
    ]).then(([weights, profile, localKg]) => {
      if (!alive) return
      const kg = latestBodyWeight(weights.rows)?.weight_kg ?? profile.profile?.weight_kg ?? localKg
      setWeightKg(normalizeBodyWeight(kg))
      setSessionMinutes(profile.profile?.session_minutes ?? null)
      setGoal(profile.profile?.goal ?? null)
    })
    return () => { alive = false }
  }, [store, userId])

  const fuel = useMemo(
    () => suggestFuel({ date, gymClock, today, now, weightKg, sessionMinutes, goal }),
    [date, gymClock, today, now, weightKg, sessionMinutes, goal],
  )
  const upcoming = nextMeal(fuel)

  const setWeekly = (day: DayId, time: Clock | null) => onSchedule(withWeeklyTime(schedule, day, time))
  const setTodayTime = (time: Clock | null) => onSchedule(withDateTime(schedule, date, time))

  return (
    <div className={embedded ? 'fuel-page embedded' : 'fuel-page'}>
      <header className="fuel-top">
        <div className="fuel-title">
          <div>
            <small className="muted">Eat so you are ready to train</small>
            <h2>Fuel</h2>
          </div>
          {!embedded && (
            <button className="round" onClick={onClose} aria-label="Back">
              <X size={18} aria-hidden />
            </button>
          )}
        </div>
        <DateStrip date={date} onDate={onDate} plan={plan} overrides={overrides} />
        <div className="fuel-panes" role="tablist" aria-label="Fuel sections">
          <button type="button" role="tab" aria-selected={pane === 'meals'} className={pane === 'meals' ? 'active' : ''} onClick={() => setPane('meals')}>
            Before gym
          </button>
          <button type="button" role="tab" aria-selected={pane === 'calories'} className={pane === 'calories' ? 'active' : ''} onClick={() => setPane('calories')}>
            Calories
          </button>
        </div>
      </header>

      <div className="fuel-body">
        <SyncBanner store={store} onSignIn={onSignIn} />
        {pane === 'calories' ? (
          <>
          <FoodPage
            embedded
            nested
            date={date}
            onDate={onDate}
            store={store}
            signedIn={signedIn}
            onSignIn={onSignIn}
            onClose={onClose}
            burnedKcal={burnedKcal}
          />
          <DayPhotos date={date} />
          </>
        ) : (
        <>
        <section className="fuel-hero">
          <b>{fuel.headline}</b>
          <p>
            {fuel.rest
              ? 'No gym start is set for this date.'
              : `Gym at ${fuel.gymWhen}${overridden ? ' · changed for this date only' : weeklyClock ? ` · usual ${DAY_LABEL[dayIdOf(date)]} time` : ''}`}
          </p>
          {upcoming && !fuel.rest && (
            <p>
              Eat {upcoming.carbs_g} g carbs and {upcoming.protein_g} g protein
              {upcoming.status === 'now' ? ' now' : ` at ${upcoming.when}`}.
            </p>
          )}
        </section>

        <section className="fuel-card">
          <h3>This date’s gym time</h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Change only this day when the usual schedule slips. Meals move with the new time.
          </p>
          <div className="fuel-time-row">
            <input
              type="time"
              aria-label="Gym time for this date"
              value={gymClock ?? ''}
              onChange={(e) => isClock(e.target.value) && setTodayTime(e.target.value)}
            />
            {overridden && (
              <button type="button" className="pill" onClick={() => onSchedule(withoutDateTime(schedule, date))}>
                <ArrowCounterClockwise size={14} aria-hidden /> Use usual time
              </button>
            )}
            <button type="button" className="pill" onClick={() => setTodayTime(null)}>
              <Prohibit size={14} aria-hidden /> No gym this date
            </button>
          </div>
        </section>

        <section className="fuel-card">
          <h3>What to eat before the gym</h3>
          {fuel.rest ? (
            <p className="muted empty">
              <Moon className="icon" size={16} aria-hidden /> Rest day. Set a gym time above if you train anyway.
            </p>
          ) : (
            <ol className="fuel-meals">
              {fuel.meals.map((m) => (
                <li key={`${m.kind}-${m.date}-${m.clock}`} className={`fuel-meal ${m.status}`}>
                  <div className="fuel-meal-head">
                    <b>{m.title}{m.status === 'now' ? ' · now' : m.status === 'missed' ? ' · passed' : ''}</b>
                    <time dateTime={`${m.date}T${m.clock}`}>{m.when}</time>
                  </div>
                  <div className="fuel-macros">
                    <span>{m.carbs_g} g carbs</span>
                    <span>{m.protein_g} g protein</span>
                    <span>{m.fat_g} g fat</span>
                    <span>{m.kcal} kcal</span>
                  </div>
                  <p>{m.plate}</p>
                  <small>{m.why}</small>
                </li>
              ))}
            </ol>
          )}
          <p className="fuel-note">{fuel.note}</p>
        </section>

        <section className="fuel-card">
          <h3>Usual gym times<small>same each week</small></h3>
          <p className="muted" style={{ margin: 0, fontSize: 13 }}>
            Most days follow this. A date change above never rewrites these times.
          </p>
          <div className="fuel-week">
            {DAYS.map((day) => {
              const time = schedule.weekly[day]
              return (
                <div key={day} className="fuel-week-row">
                  <b>{DAY_LABEL[day]}</b>
                  <input
                    type="time"
                    aria-label={`${DAY_LABEL[day]} gym time`}
                    value={time ?? '18:30'}
                    disabled={time == null}
                    onChange={(e) => isClock(e.target.value) && setWeekly(day, e.target.value)}
                  />
                  <button
                    type="button"
                    className="pill"
                    aria-pressed={time != null}
                    onClick={() => setWeekly(day, time == null ? '18:30' : null)}
                  >
                    {time == null ? 'Add' : 'Off'}
                  </button>
                </div>
              )
            })}
          </div>
        </section>
        </>
        )}
      </div>
    </div>
  )
}

export function FuelHomeCard({ plan, onOpen }: { plan: ReturnType<typeof suggestFuel>; onOpen: () => void }) {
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

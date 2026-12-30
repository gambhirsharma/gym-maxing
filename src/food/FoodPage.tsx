import { useEffect, useRef, useState } from 'react'
import { Camera, CaretLeft, CaretRight, PencilSimple, Sparkle, Trash, X } from '@phosphor-icons/react'
import { SyncBanner } from '../log/SyncBanner'
import { useSync } from '../log/offline'
import type { WorkoutStore } from '../log/store'
import { addDays, fromISODate, todayISO } from '../plan'
import { estimateMeal, preparePhoto } from './estimate'
import {
  DESCRIPTION_MAX, GOAL_MAX, GOAL_MIN, NAME_MAX, NUTRIENTS, cleanNutrition, normalizeGoal, sumNutrition, upsertFood,
  type EstimatedItem, type FoodEntry, type FoodSource, type Nutrition,
} from './food'
import './food.css'

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const LABEL: Record<keyof Nutrition, string> = {
  calories: 'Calories (kcal)', protein_g: 'Protein (g)', carbs_g: 'Carbs (g)', fat_g: 'Fat (g)',
}

/** A meal being checked before it is saved. Numbers stay text while they are typed. */
type Draft = {
  id: string | null
  created_at: string | null
  source: FoodSource
  name: string
  amounts: Record<keyof Nutrition, string>
  items: EstimatedItem[]
  note: string
}

const toText = (n: Nutrition) =>
  Object.fromEntries(NUTRIENTS.map((k) => [k, String(n[k])])) as Record<keyof Nutrition, string>
const BLANK = { calories: '', protein_g: '', carbs_g: '', fat_g: '' }
const manualDraft = (name = ''): Draft =>
  ({ id: null, created_at: null, source: 'manual', name: name.slice(0, NAME_MAX), amounts: BLANK, items: [], note: '' })

export function FoodPage({ embedded, nested, date, onDate, store, signedIn, onSignIn, onClose, burnedKcal }: {
  embedded: boolean
  /** Shown inside Fuel: no page chrome, date strip or close button. */
  nested?: boolean
  date: string
  onDate: (d: string) => void
  store: WorkoutStore | null
  signedIn: boolean
  onSignIn: () => void
  onClose: () => void
  /** Calories from treadmill (or other cardio) logged on this date. */
  burnedKcal?: number
}) {
  const { epoch } = useSync(store)
  const [entries, setEntries] = useState<FoodEntry[]>([])
  const [goal, setGoal] = useState<number | null>(null)
  const [goalText, setGoalText] = useState<string | null>(null)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const review = useRef<HTMLFormElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => setEntries([]), [store, date])
  useEffect(() => {
    if (!store) return
    let alive = true
    store.foodOn(date).then((r) => {
      if (!alive) return
      setEntries(r.entries)
      if (r.error) setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [store, date, epoch])
  useEffect(() => {
    if (!store) return
    let alive = true
    store.loadCalorieGoal().then((r) => {
      if (!alive) return
      setGoal(r.goal)
      if (r.error) setError(r.error)
    })
    return () => {
      alive = false
    }
  }, [store, epoch])

  const reviewing = draft != null
  useEffect(() => {
    if (reviewing) review.current?.scrollIntoView({ block: 'nearest' })
  }, [reviewing])

  const total = sumNutrition(entries)
  const percent = goal ? Math.min(100, Math.round((total.calories / goal) * 100)) : 0
  const left = goal ? goal - total.calories : 0

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      setPhoto(await preparePhoto(file))
    } catch {
      setError('That photo couldn’t be opened. Try another one.')
    }
  }

  const estimate = async () => {
    const mine = new AbortController()
    request.current = mine
    setBusy(true)
    setError(null)
    const { estimate: result, error: failed } = await estimateMeal({ description: description.trim(), photo }, mine.signal)
    if (mine.signal.aborted) return
    setBusy(false)
    if (!result) return setError(failed)
    setDraft({
      id: null,
      created_at: null,
      source: photo ? 'photo' : 'text',
      name: result.name,
      amounts: toText(cleanNutrition(sumNutrition(result.items))),
      items: result.items,
      note: result.note,
    })
  }

  const cancelEstimate = () => {
    request.current?.abort()
    setBusy(false)
  }

  const removeItem = (index: number) => {
    if (!draft) return
    const items = draft.items.filter((_, i) => i !== index)
    setDraft({ ...draft, items, amounts: toText(cleanNutrition(sumNutrition(items))) })
  }

  const save = async () => {
    if (!store || !draft) return
    const name = draft.name.trim()
    if (!name || draft.amounts.calories.trim() === '') return setError('Enter a name and the calories.')
    const amounts = Object.fromEntries(NUTRIENTS.map((k) => [k, draft.amounts[k].replace(',', '.')]))
    const entry: FoodEntry = {
      ...cleanNutrition(amounts),
      id: draft.id ?? crypto.randomUUID(),
      eaten_on: date,
      name,
      source: draft.source,
      created_at: draft.created_at ?? new Date().toISOString(),
    }
    const failed = await store.saveFood(entry)
    setError(failed)
    if (failed) return
    setEntries((all) => upsertFood(all, entry))
    setDraft(null)
    if (!draft.id) {
      setDescription('')
      setPhoto(null)
    }
  }

  const remove = async (entry: FoodEntry) => {
    if (!store || !confirm(`Delete ${entry.name}?`)) return
    const failed = await store.deleteFood(entry.id)
    setError(failed)
    if (failed) return
    setEntries((all) => all.filter((e) => e.id !== entry.id))
    if (draft?.id === entry.id) setDraft(null)
  }

  const saveGoal = async () => {
    if (!store || goalText == null) return
    const next = normalizeGoal(goalText.trim())
    if (goalText.trim() && next == null) return setError(`Choose a goal between ${GOAL_MIN} and ${GOAL_MAX} kcal.`)
    const failed = await store.saveCalorieGoal(next)
    setError(failed)
    if (failed) return
    setGoal(next)
    setGoalText(null)
  }

  const goTo = (d: string) => {
    // A meal being edited belongs to the date it was opened on.
    if (draft?.id) setDraft(null)
    onDate(d)
  }

  const body = (
      <main className={nested ? 'food-nested' : 'workout-body'}>
        {!nested && <SyncBanner store={store} onSignIn={onSignIn} />}

        <section className="food-card" aria-label="Day total">
          <div className="food-total">
            <div><b>{total.calories}</b><span>{goal ? `of ${goal} kcal` : 'kcal eaten'}</span></div>
            {goalText == null && (
              <button className="pill" onClick={() => setGoalText(goal ? String(goal) : '')}>
                <PencilSimple size={14} aria-hidden /> {goal ? 'Goal' : 'Set a goal'}
              </button>
            )}
          </div>
          {goalText != null && (
            <form className="food-goal" onSubmit={(e) => { e.preventDefault(); void saveGoal() }}>
              <label className="food-field">
                <span>Daily goal (kcal)</span>
                <input inputMode="numeric" value={goalText} placeholder="e.g. 2200" autoFocus onChange={(e) => setGoalText(e.target.value)} />
              </label>
              <button className="btn-quiet" type="button" onClick={() => setGoalText(null)}>Cancel</button>
              <button className="btn-quiet accent" type="submit">Save</button>
            </form>
          )}
          {goal != null && (
            <>
              <div className="progress" role="progressbar" aria-label="Calories eaten" aria-valuemin={0} aria-valuemax={100} aria-valuenow={percent}>
                <span style={{ width: `${percent}%` }} />
              </div>
              <p className="muted food-left">{left >= 0 ? `${left} kcal left` : `${-left} kcal over your goal`}</p>
            </>
          )}
          {burnedKcal != null && burnedKcal > 0 && (
            <p className="muted food-left">Treadmill today: {burnedKcal} kcal. Net {total.calories - burnedKcal} kcal.</p>
          )}
          <div className="food-macros">
            <div><b>{total.protein_g} g</b><span>Protein</span></div>
            <div><b>{total.carbs_g} g</b><span>Carbs</span></div>
            <div><b>{total.fat_g} g</b><span>Fat</span></div>
          </div>
        </section>

        {error && <p className="form-msg error" role="alert">{error}</p>}

        {draft ? (
          <form className="food-card" ref={review} onSubmit={(e) => { e.preventDefault(); void save() }}>
            <h3>{draft.id ? 'Edit meal' : draft.source === 'manual' ? 'Add a meal' : 'Check the estimate'}</h3>
            {draft.items.length > 0 && (
              <ul className="food-items">
                {draft.items.map((item, i) => (
                  <li key={`${item.name}-${i}`}>
                    <span><b>{item.name}</b><small className="muted">{item.portion}</small></span>
                    <span className="food-kcal">{item.calories} kcal</span>
                    <button type="button" className="round" aria-label={`Remove ${item.name}`} disabled={draft.items.length === 1} onClick={() => removeItem(i)}>
                      <X size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            {draft.note && <p className="muted food-note">{draft.note}</p>}
            <label className="food-field">
              <span>Name</span>
              <input value={draft.name} maxLength={NAME_MAX} onChange={(e) => setDraft({ ...draft, name: e.target.value })} />
            </label>
            <div className="food-amounts">
              {NUTRIENTS.map((k) => (
                <label className="food-field" key={k}>
                  <span>{LABEL[k]}</span>
                  <input
                    inputMode="decimal"
                    value={draft.amounts[k]}
                    placeholder="0"
                    onChange={(e) => setDraft({ ...draft, amounts: { ...draft.amounts, [k]: e.target.value } })}
                  />
                </label>
              ))}
            </div>
            <div className="food-actions">
              <button className="btn-quiet" type="button" onClick={() => setDraft(null)}>Cancel</button>
              <button className="btn-quiet accent" type="submit">Save meal</button>
            </div>
          </form>
        ) : (
          <section className="food-card">
            <h3>Add a meal</h3>
            {signedIn ? (
              <>
                {photo && (
                  <div className="food-photo">
                    <img src={photo} alt="Your meal" />
                    <button className="round" aria-label="Remove photo" disabled={busy} onClick={() => setPhoto(null)}><X size={16} aria-hidden /></button>
                  </div>
                )}
                <textarea
                  aria-label="Describe the meal"
                  rows={2}
                  maxLength={DESCRIPTION_MAX}
                  value={description}
                  disabled={busy}
                  placeholder={photo ? 'Add details, e.g. cooked in olive oil' : 'e.g. 150 g chicken, a cup of rice, broccoli'}
                  onChange={(e) => setDescription(e.target.value)}
                />
                <div className="food-actions">
                  <label className={busy ? 'btn-quiet food-pick disabled' : 'btn-quiet food-pick'}>
                    <Camera className="icon" size={20} aria-hidden /> {photo ? 'Change' : 'Photo'}
                    <input
                      type="file"
                      accept="image/*"
                      disabled={busy}
                      onChange={(e) => {
                        void pickPhoto(e.target.files?.[0])
                        e.target.value = ''
                      }}
                    />
                  </label>
                  {busy ? (
                    <button className="btn-quiet" onClick={cancelEstimate}>Cancel</button>
                  ) : (
                    <button className="btn-quiet accent" disabled={!photo && !description.trim()} onClick={estimate}>
                      <Sparkle className="icon" size={18} aria-hidden /> Estimate
                    </button>
                  )}
                </div>
                <p className="muted food-note" role="status">
                  {busy ? 'Estimating calories…' : 'Photos are sent to AI for the estimate and not stored.'}
                </p>
              </>
            ) : (
              <div className="food-signin">
                <p className="muted">Sign in to estimate calories from a photo or a description.</p>
                <button className="pill" onClick={onSignIn}>Sign in</button>
              </div>
            )}
            <button className="btn-quiet" disabled={busy} onClick={() => { setError(null); setDraft(manualDraft(description)) }}>
              <PencilSimple className="icon" size={18} aria-hidden /> Enter by hand
            </button>
          </section>
        )}

        <section>
          <h3>Meals<small>{entries.length}</small></h3>
          {entries.length === 0 ? (
            <p className="muted food-note">Nothing logged for this day.</p>
          ) : (
            <ul className="food-list">
              {entries.map((entry) => (
                <li key={entry.id}>
                  <button
                    className="food-entry"
                    aria-label={`Edit ${entry.name}`}
                    onClick={() => {
                      setError(null)
                      setDraft({ id: entry.id, created_at: entry.created_at, source: entry.source, name: entry.name, amounts: toText(entry), items: [], note: '' })
                    }}
                  >
                    <span>
                      <b>{entry.name}</b>
                      <small className="muted">P {entry.protein_g} g · C {entry.carbs_g} g · F {entry.fat_g} g{entry.source === 'manual' ? '' : ' · AI estimate'}</small>
                    </span>
                    <span className="food-kcal">{entry.calories} kcal</span>
                  </button>
                  <button className="round" aria-label={`Delete ${entry.name}`} onClick={() => void remove(entry)}><Trash size={16} aria-hidden /></button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </main>
  )

  if (nested) return <div className="food-page nested">{body}</div>

  return (
    <div className={embedded ? 'workout-page food-page embedded' : 'workout-page food-page'} role={embedded ? undefined : 'dialog'} aria-label="Food">
      <header className="workout-top">
        <div className="workout-title">
          <div>
            <small className="muted">{date === todayISO() ? 'Today' : dayFmt.format(fromISODate(date))}</small>
            <h2>Food</h2>
          </div>
          <div className="food-nav">
            {date !== todayISO() && <button className="pill" onClick={() => goTo(todayISO())}>Today</button>}
            <button className="round" aria-label="Previous day" onClick={() => goTo(addDays(date, -1))}><CaretLeft size={18} aria-hidden /></button>
            <button className="round" aria-label="Next day" onClick={() => goTo(addDays(date, 1))}><CaretRight size={18} aria-hidden /></button>
            {!embedded && <button className="round" aria-label="Close food" onClick={onClose} autoFocus><X size={18} aria-hidden /></button>}
          </div>
        </div>
      </header>
      {body}
    </div>
  )
}

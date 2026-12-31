import { useEffect, useRef, useState } from 'react'
import { Camera, CaretLeft, CaretRight, PencilSimple, Plus, Sparkle, Trash, X } from '@phosphor-icons/react'
import { SyncBanner } from '../log/SyncBanner'
import { latestBodyWeight } from '../log/bodyWeight'
import { useSync } from '../log/offline'
import type { WorkoutStore } from '../log/store'
import { addDays, fromISODate, todayISO } from '../plan'
import { estimateMeal, loadTargetProfile, preparePhoto } from './estimate'
import { deleteMealPhotosForFood, keepPhotosEnabled, saveMealPhoto } from '../photos/store'
import {
  DESCRIPTION_MAX, ESTIMATE_DISCLAIMER, GOAL_MAX, GOAL_MIN, NAME_MAX, NUTRIENTS, blankItem, cleanNutrition,
  formatPortionGrams, normalizeGoal, parsePortionGrams, scaleNutrition, sumNutrition, upsertFood,
  type EstimatedItem, type FoodEntry, type FoodSource, type Nutrition,
} from './food'
import { defaultFoodTargets, proteinTarget } from './targets'
import './food.css'

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', day: 'numeric', month: 'short' })
const LABEL: Record<keyof Nutrition, string> = {
  calories: 'Calories (kcal)', protein_g: 'Protein (g)', carbs_g: 'Carbs (g)', fat_g: 'Fat (g)',
}

/** A meal being checked before it is saved. Numbers stay text while they are typed. */
type ItemDraft = {
  name: string
  portion: string
  grams: string | null
  baseGrams: number | null
  base: Nutrition
  amounts: Record<keyof Nutrition, string>
}

type Draft = {
  id: string | null
  created_at: string | null
  source: FoodSource
  name: string
  amounts: Record<keyof Nutrition, string>
  items: ItemDraft[]
  note: string
}

const toText = (n: Nutrition) =>
  Object.fromEntries(NUTRIENTS.map((k) => [k, String(n[k])])) as Record<keyof Nutrition, string>
const BLANK = { calories: '', protein_g: '', carbs_g: '', fat_g: '' }
const parseAmounts = (amounts: Record<keyof Nutrition, string>) =>
  Object.fromEntries(NUTRIENTS.map((k) => [k, amounts[k].replace(',', '.')]))
const proteinKey = (userId?: string) => `gymmaxing.proteinGoal.${userId ?? 'local'}`
const PROTEIN_MIN = 40
const PROTEIN_MAX = 400
function normalizeProteinGoal(raw: unknown): number | null {
  if (raw == null || raw === '') return null
  const n = Math.round(Number(raw))
  return n >= PROTEIN_MIN && n <= PROTEIN_MAX ? n : null
}

const toItemDraft = (item: EstimatedItem): ItemDraft => {
  const grams = parsePortionGrams(item.portion)
  const base = cleanNutrition(item)
  return {
    name: item.name,
    portion: item.portion,
    grams: grams == null ? null : String(grams),
    baseGrams: grams,
    base,
    amounts: toText(base),
  }
}

const fromItemDraft = (item: ItemDraft): EstimatedItem => ({
  name: item.name.trim().slice(0, 80),
  portion: item.grams != null && item.grams.trim() !== '' && Number(item.grams.replace(',', '.')) > 0
    ? formatPortionGrams(Number(item.grams.replace(',', '.')))
    : item.portion,
  ...cleanNutrition(parseAmounts(item.amounts)),
})

const itemsNutrition = (items: ItemDraft[]) => sumNutrition(items.map(fromItemDraft))

const withItems = (draft: Draft, items: ItemDraft[]): Draft => {
  if (!items.length) return { ...draft, items }
  const sum = cleanNutrition(itemsNutrition(items))
  const empty = NUTRIENTS.every((k) => sum[k] === 0)
  if (empty && draft.amounts.calories.trim() !== '') return { ...draft, items }
  return { ...draft, items, amounts: toText(sum) }
}

const manualDraft = (name = ''): Draft =>
  ({ id: null, created_at: null, source: 'manual', name: name.slice(0, NAME_MAX), amounts: BLANK, items: [], note: '' })

export function FoodPage({ embedded, nested, date, onDate, store, signedIn, onSignIn, onClose, burnedKcal, userId }: {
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
  userId?: string
}) {
  const { epoch } = useSync(store)
  const [entries, setEntries] = useState<FoodEntry[]>([])
  const [entriesReady, setEntriesReady] = useState(false)
  const [goal, setGoal] = useState<number | null>(null)
  const [goalText, setGoalText] = useState<string | null>(null)
  const [proteinGoal, setProteinGoal] = useState<number | null>(null)
  const [suggestedKcal, setSuggestedKcal] = useState<number | null>(null)
  const [description, setDescription] = useState('')
  const [photo, setPhoto] = useState<string | null>(null)
  const [draft, setDraft] = useState<Draft | null>(null)
  const [busy, setBusy] = useState(false)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [proteinText, setProteinText] = useState<string | null>(null)
  const request = useRef<AbortController | null>(null)
  const review = useRef<HTMLFormElement>(null)

  useEffect(() => () => request.current?.abort(), [])

  useEffect(() => {
    setEntries([])
    setEntriesReady(false)
    setDraft(null)
    setDescription('')
    setPhoto(null)
    setError(null)
  }, [store, date])
  useEffect(() => {
    if (!store) return
    let alive = true
    store.foodOn(date).then((r) => {
      if (!alive) return
      setEntries(r.entries)
      setEntriesReady(true)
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
  useEffect(() => {
    if (!store) {
      setProteinGoal(null)
      setSuggestedKcal(null)
      return
    }
    let alive = true
    Promise.all([
      store.loadBodyWeights(),
      signedIn ? loadTargetProfile() : Promise.resolve(null),
    ]).then(([weights, profile]) => {
      if (!alive) return
      const loggedKg = latestBodyWeight(weights.rows)?.weight_kg ?? null
      const weight = profile?.weight_kg ?? loggedKg
      const merged = profile ? { ...profile, weight_kg: weight } : weight != null ? { weight_kg: weight } : null
      const targets = merged ? defaultFoodTargets(merged) : null
      setSuggestedKcal(targets?.calories ?? null)
      const savedProtein = normalizeProteinGoal(localStorage.getItem(proteinKey(userId)) ?? localStorage.getItem('gymmaxing.proteinGoal'))
      setProteinGoal(savedProtein ?? targets?.protein_g ?? proteinTarget(weight))
    })
    return () => {
      alive = false
    }
  }, [store, signedIn, userId, epoch])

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
      items: result.items.map(toItemDraft),
      note: result.note,
    })
  }

  const cancelEstimate = () => {
    request.current?.abort()
    setBusy(false)
  }

  const patchItem = (index: number, next: ItemDraft) => {
    if (!draft) return
    setDraft(withItems(draft, draft.items.map((item, i) => (i === index ? next : item))))
  }

  const setItemGrams = (index: number, gramsText: string) => {
    if (!draft) return
    const item = draft.items[index]
    const next: ItemDraft = { ...item, grams: gramsText }
    const grams = parsePortionGrams(gramsText) ?? Number(gramsText.replace(',', '.'))
    if (item.baseGrams && Number.isFinite(grams) && grams > 0) {
      const scaled = scaleNutrition(item.base, grams / item.baseGrams)
      next.portion = formatPortionGrams(grams)
      next.amounts = toText(scaled)
    }
    patchItem(index, next)
  }

  const setItemPortion = (index: number, portion: string) => {
    if (!draft) return
    const item = draft.items[index]
    patchItem(index, { ...item, portion, grams: null, baseGrams: null })
  }

  const commitItemPortion = (index: number) => {
    if (!draft) return
    const item = draft.items[index]
    const grams = parsePortionGrams(item.portion)
    if (grams == null) return
    patchItem(index, {
      ...item,
      portion: formatPortionGrams(grams),
      grams: String(grams),
      baseGrams: grams,
      base: cleanNutrition(parseAmounts(item.amounts)),
    })
  }

  const setItemAmount = (index: number, key: keyof Nutrition, value: string) => {
    if (!draft) return
    const item = draft.items[index]
    const amounts = { ...item.amounts, [key]: value }
    const grams = item.grams != null ? Number(item.grams.replace(',', '.')) : NaN
    patchItem(index, {
      ...item,
      amounts,
      base: cleanNutrition(parseAmounts(amounts)),
      baseGrams: Number.isFinite(grams) && grams > 0 ? grams : item.baseGrams,
    })
  }

  const removeItem = (index: number) => {
    if (!draft) return
    setDraft(withItems(draft, draft.items.filter((_, i) => i !== index)))
  }

  const addItem = () => {
    if (!draft) return
    setDraft(withItems(draft, [...draft.items, toItemDraft(blankItem())]))
  }

  const save = async () => {
    if (!store || !draft || saving) return
    const name = draft.name.trim()
    if (!name || draft.amounts.calories.trim() === '') return setError('Enter a name and the calories.')
    const amounts = parseAmounts(draft.amounts)
    const entry: FoodEntry = {
      ...cleanNutrition(amounts),
      id: draft.id ?? crypto.randomUUID(),
      eaten_on: date,
      name,
      source: draft.source,
      created_at: draft.created_at ?? new Date().toISOString(),
      items: draft.items.map(fromItemDraft).filter((item) => item.name),
    }
    setSaving(true)
    try {
      const failed = await store.saveFood(entry)
      setError(failed)
      if (failed) return
      setEntries((all) => upsertFood(all, entry))
      if (photo && keepPhotosEnabled()) {
        try {
          await saveMealPhoto({
            id: crypto.randomUUID(),
            eaten_on: date,
            meal: 'lunch',
            food_id: entry.id,
            created_at: entry.created_at,
            jpeg: photo,
          })
        } catch {
          setError('The meal was saved, but the photo copy could not be kept on this device.')
        }
      }
      setDraft(null)
      if (!draft.id) {
        setDescription('')
        setPhoto(null)
      }
    } finally {
      setSaving(false)
    }
  }

  const remove = async (entry: FoodEntry) => {
    if (!store || !confirm(`Delete ${entry.name}?`)) return
    const failed = await store.deleteFood(entry.id)
    setError(failed)
    if (failed) return
    setEntries((all) => all.filter((e) => e.id !== entry.id))
    if (draft?.id === entry.id) setDraft(null)
    await deleteMealPhotosForFood(entry.id).catch(() => undefined)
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

  const saveProtein = () => {
    if (proteinText == null) return
    const next = normalizeProteinGoal(proteinText.trim())
    if (proteinText.trim() && next == null) return setError(`Choose a protein goal between ${PROTEIN_MIN} and ${PROTEIN_MAX} g.`)
    if (next == null) localStorage.removeItem(proteinKey(userId))
    else localStorage.setItem(proteinKey(userId), String(next))
    setProteinGoal(next)
    setProteinText(null)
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
                <input inputMode="numeric" value={goalText} placeholder={suggestedKcal ? `e.g. ${suggestedKcal}` : 'e.g. 2200'} autoFocus onChange={(e) => setGoalText(e.target.value)} />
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
          {goal == null && suggestedKcal != null && (
            <p className="muted food-left">
              Suggested daily target: {suggestedKcal} kcal.
              {' '}
              <button type="button" className="pill" onClick={() => { setGoalText(String(suggestedKcal)) }}>Use this goal</button>
            </p>
          )}
          {proteinText == null ? (
            <button type="button" className="pill" onClick={() => setProteinText(proteinGoal != null ? String(proteinGoal) : '')}>
              <PencilSimple size={14} aria-hidden /> {proteinGoal != null ? 'Protein goal' : 'Set protein goal'}
            </button>
          ) : (
            <form className="food-goal" onSubmit={(e) => { e.preventDefault(); saveProtein() }}>
              <label className="food-field">
                <span>Daily protein (g)</span>
                <input inputMode="numeric" value={proteinText} placeholder="e.g. 140" autoFocus onChange={(e) => setProteinText(e.target.value)} />
              </label>
              <button className="btn-quiet" type="button" onClick={() => setProteinText(null)}>Cancel</button>
              <button className="btn-quiet accent" type="submit">Save</button>
            </form>
          )}
          {burnedKcal != null && burnedKcal > 0 && (
            <p className="muted food-left">Treadmill today: {burnedKcal} kcal. Net {total.calories - burnedKcal} kcal.</p>
          )}
          <div className="food-macros">
            <div>
              <b>{total.protein_g} g</b>
              <span>{proteinGoal != null ? `Protein of ${proteinGoal} g` : 'Protein'}</span>
            </div>
            <div><b>{total.carbs_g} g</b><span>Carbs</span></div>
            <div><b>{total.fat_g} g</b><span>Fat</span></div>
          </div>
          <p className="muted food-note">{ESTIMATE_DISCLAIMER}</p>
        </section>

        {error && <p className="form-msg error" role="alert">{error}</p>}

        {draft ? (
          <form className="food-card" ref={review} onSubmit={(e) => { e.preventDefault(); void save() }}>
            <h3>{draft.id ? 'Edit meal' : draft.source === 'manual' ? 'Add a meal' : 'Check the estimate'}</h3>
            {draft.source !== 'manual' && <p className="muted food-note">{ESTIMATE_DISCLAIMER}</p>}
            {draft.items.length > 0 && (
              <ul className="food-items">
                {draft.items.map((item, i) => (
                  <li key={`item-${i}`} className="food-item">
                    <div className="food-item-head">
                      <label className="food-field">
                        <span>Item</span>
                        <input
                          value={item.name}
                          maxLength={80}
                          placeholder="Food name"
                          onChange={(e) => patchItem(i, { ...item, name: e.target.value })}
                        />
                      </label>
                      <button type="button" className="round" aria-label={`Remove ${item.name || 'item'}`} onClick={() => removeItem(i)}>
                        <X size={16} aria-hidden />
                      </button>
                    </div>
                    {item.grams != null ? (
                      <label className="food-field">
                        <span>Grams</span>
                        <input
                          inputMode="decimal"
                          value={item.grams}
                          onChange={(e) => setItemGrams(i, e.target.value)}
                        />
                      </label>
                    ) : (
                      <label className="food-field">
                        <span>Portion</span>
                        <input
                          value={item.portion}
                          maxLength={60}
                          placeholder="e.g. 1 slice or 150 g"
                          onChange={(e) => setItemPortion(i, e.target.value)}
                          onBlur={() => commitItemPortion(i)}
                        />
                      </label>
                    )}
                    <div className="food-amounts">
                      {NUTRIENTS.map((k) => (
                        <label className="food-field" key={k}>
                          <span>{LABEL[k]}</span>
                          <input
                            inputMode="decimal"
                            value={item.amounts[k]}
                            placeholder="0"
                            onChange={(e) => setItemAmount(i, k, e.target.value)}
                          />
                        </label>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
            )}
            <button className="btn-quiet" type="button" onClick={addItem}>
              <Plus className="icon" size={18} aria-hidden /> Add item
            </button>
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
              <button className="btn-quiet accent" type="submit" disabled={saving}>{saving ? 'Saving…' : 'Save meal'}</button>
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
                      capture="environment"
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
                  {busy ? 'Estimating calories…' : `Photos are sent to AI for the estimate. ${keepPhotosEnabled() ? 'A copy stays on this device.' : 'They are not stored.'} ${ESTIMATE_DISCLAIMER}`}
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
          {!entriesReady ? (
            <p className="muted food-note">Loading meals…</p>
          ) : entries.length === 0 ? (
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
                      setDraft({ id: entry.id, created_at: entry.created_at, source: entry.source, name: entry.name, amounts: toText(entry), items: entry.items.map(toItemDraft), note: '' })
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

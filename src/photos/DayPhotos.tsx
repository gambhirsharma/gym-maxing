import { useEffect, useState } from 'react'
import { Camera, Trash, X } from '@phosphor-icons/react'
import { preparePhoto } from '../food/estimate'
import { deleteMealPhoto, keepPhotosEnabled, listMealPhotos, saveMealPhoto, updateMealPhoto, type MealPhoto } from './store'
import './photos.css'

const MEALS = ['breakfast', 'lunch', 'dinner', 'snack'] as const

export function DayPhotos({ date }: { date: string }) {
  const [photos, setPhotos] = useState<MealPhoto[]>([])
  const [ready, setReady] = useState(false)
  const [open, setOpen] = useState<MealPhoto | null>(null)
  const [meal, setMeal] = useState<(typeof MEALS)[number]>('lunch')
  const [error, setError] = useState<string | null>(null)
  const keep = keepPhotosEnabled()

  const reload = () => {
    void listMealPhotos(date)
      .then((rows) => {
        setPhotos(rows)
        setReady(true)
      })
      .catch(() => {
        setError('Could not read photos on this device.')
        setReady(true)
      })
  }
  useEffect(() => {
    setReady(false)
    reload()
  }, [date])
  useEffect(() => {
    if (!open) return
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return
      e.stopPropagation()
      setOpen(null)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open])

  const add = async (file: File | undefined) => {
    if (!file) return
    setError(null)
    try {
      const jpeg = await preparePhoto(file)
      await saveMealPhoto({
        id: crypto.randomUUID(),
        eaten_on: date,
        meal,
        food_id: null,
        created_at: new Date().toISOString(),
        jpeg,
      })
      reload()
    } catch {
      setError('That photo couldn’t be saved.')
    }
  }

  if (!keep) {
    return (
      <section className="day-photos">
        <h3>Food photos</h3>
        <p className="muted">Photos stay off unless you turn on “Keep meal photos on this device” in Account → Preferences.</p>
      </section>
    )
  }

  return (
    <section className="day-photos">
      <h3>Food photos<small>{photos.length}</small></h3>
      <div className="day-photos-add">
        <select aria-label="Meal" value={meal} onChange={(e) => setMeal(e.target.value as typeof meal)}>
          {MEALS.map((m) => <option key={m} value={m}>{m}</option>)}
        </select>
        <label className="btn-quiet food-pick">
          <Camera size={16} aria-hidden /> Add photo
          <input type="file" accept="image/*" capture="environment" onChange={(e) => { void add(e.target.files?.[0]); e.target.value = '' }} />
        </label>
      </div>
      {error && <p className="form-msg error" role="alert">{error}</p>}
      {!ready ? (
        <p className="muted">Loading photos…</p>
      ) : photos.length === 0 ? (
        <p className="muted">No photos kept for this day.</p>
      ) : (
        <ul className="day-photos-grid">
          {photos.map((photo, i) => (
            <li key={photo.id}>
              <button type="button" aria-label={`Open ${photo.meal ?? 'meal'} photo ${i + 1}`} onClick={() => setOpen(photo)}>
                <img src={photo.jpeg} alt={`${photo.meal ?? 'Meal'} photo`} />
              </button>
              <button
                type="button"
                className="round"
                aria-label="Delete photo"
                onClick={() => void deleteMealPhoto(photo.id).then(reload).catch(() => setError('That photo couldn’t be deleted.'))}
              >
                <Trash size={14} aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      {open && (
        <div className="session-sheet" role="presentation" onClick={() => setOpen(null)}>
          <div className="session-sheet-card" role="dialog" aria-modal="true" aria-label="Meal photo" onClick={(e) => e.stopPropagation()}>
            <img src={open.jpeg} alt={open.meal ?? 'Meal'} />
            <select
              aria-label="Meal tag"
              value={open.meal ?? 'lunch'}
              onChange={(e) => {
                const meal = e.target.value as MealPhoto['meal']
                void updateMealPhoto(open.id, { meal }).then(() => {
                  setOpen({ ...open, meal })
                  reload()
                }).catch(() => setError('That photo tag couldn’t be saved.'))
              }}
            >
              {MEALS.map((m) => <option key={m} value={m}>{m}</option>)}
            </select>
            <button type="button" className="btn-quiet" onClick={() => setOpen(null)}><X size={16} aria-hidden /> Close</button>
          </div>
        </div>
      )}
    </section>
  )
}

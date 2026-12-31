/** Meal photos kept only on this device, never uploaded. */

export type MealPhoto = {
  id: string
  eaten_on: string
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null
  created_at: string
  jpeg: string
  /** Signed-in user, or `local` when signed out. */
  user_id: string
  /** Meal this photo was saved with, when it came from the calorie log. */
  food_id: string | null
}

const DB = 'gymmaxing-photos'
const STORE = 'meals'
const PREF = 'gymmaxing.keepPhotos'
const LOCAL = 'local'

let owner = LOCAL

export function setPhotoOwner(userId: string | null | undefined) {
  owner = userId || LOCAL
}

export function photoOwner() {
  return owner
}

export function keepPhotosEnabled(): boolean {
  return localStorage.getItem(PREF) === '1'
}

export function setKeepPhotos(on: boolean) {
  localStorage.setItem(PREF, on ? '1' : '0')
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('This browser cannot keep photos on the device.'))
      return
    }
    const req = indexedDB.open(DB, 2)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE, { keyPath: 'id' })
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error)
  })
}

function txDone(tx: IDBTransaction) {
  return new Promise<void>((resolve, reject) => {
    tx.oncomplete = () => resolve()
    tx.onerror = () => reject(tx.error)
    tx.onabort = () => reject(tx.error)
  })
}

function asPhoto(row: MealPhoto): MealPhoto {
  return {
    ...row,
    user_id: row.user_id || LOCAL,
    food_id: row.food_id ?? null,
  }
}

async function allPhotos(): Promise<MealPhoto[]> {
  const db = await openDb()
  const rows = await new Promise<MealPhoto[]>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll()
    req.onsuccess = () => resolve((req.result as MealPhoto[]) ?? [])
    req.onerror = () => reject(req.error)
  })
  // Photos saved before owner scoping belong to whoever opens them first.
  const claimed = rows.map((row) => {
    if (row.user_id) return asPhoto(row)
    return asPhoto({ ...row, user_id: owner })
  })
  if (claimed.some((row, i) => row.user_id !== rows[i]?.user_id || row.food_id !== (rows[i]?.food_id ?? null))) {
    const tx = db.transaction(STORE, 'readwrite')
    for (const row of claimed) tx.objectStore(STORE).put(row)
    await txDone(tx)
  }
  db.close()
  return claimed
}

export async function listMealPhotos(date: string): Promise<MealPhoto[]> {
  const rows = await allPhotos()
  return rows
    .filter((r) => r.user_id === owner && r.eaten_on === date)
    .sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function saveMealPhoto(photo: Omit<MealPhoto, 'user_id' | 'food_id'> & Partial<Pick<MealPhoto, 'user_id' | 'food_id'>>): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(asPhoto({ ...photo, user_id: photo.user_id || owner, food_id: photo.food_id ?? null }))
  await txDone(tx)
  db.close()
}

export async function updateMealPhoto(id: string, patch: Partial<Pick<MealPhoto, 'meal'>>): Promise<void> {
  const rows = await allPhotos()
  const row = rows.find((r) => r.id === id && r.user_id === owner)
  if (!row) return
  await saveMealPhoto({ ...row, ...patch })
}

export async function deleteMealPhoto(id: string): Promise<void> {
  const rows = await allPhotos()
  const row = rows.find((r) => r.id === id)
  if (!row || row.user_id !== owner) return
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}

export async function deleteMealPhotosForFood(foodId: string): Promise<void> {
  const rows = await allPhotos()
  const ids = rows.filter((r) => r.user_id === owner && r.food_id === foodId).map((r) => r.id)
  if (!ids.length) return
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  for (const id of ids) tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}

export async function deleteAllMealPhotos(): Promise<void> {
  const rows = await allPhotos()
  const ids = rows.filter((r) => r.user_id === owner).map((r) => r.id)
  if (!ids.length) return
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  for (const id of ids) tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}

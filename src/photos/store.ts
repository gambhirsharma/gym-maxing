/** Meal photos kept only on this device, never uploaded. */

export type MealPhoto = {
  id: string
  eaten_on: string
  meal: 'breakfast' | 'lunch' | 'dinner' | 'snack' | null
  created_at: string
  jpeg: string
}

const DB = 'gymmaxing-photos'
const STORE = 'meals'
const PREF = 'gymmaxing.keepPhotos'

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
    const req = indexedDB.open(DB, 1)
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

export async function listMealPhotos(date: string): Promise<MealPhoto[]> {
  const db = await openDb()
  const rows = await new Promise<MealPhoto[]>((resolve, reject) => {
    const req = db.transaction(STORE).objectStore(STORE).getAll()
    req.onsuccess = () => resolve((req.result as MealPhoto[]) ?? [])
    req.onerror = () => reject(req.error)
  })
  db.close()
  return rows.filter((r) => r.eaten_on === date).sort((a, b) => a.created_at.localeCompare(b.created_at))
}

export async function saveMealPhoto(photo: MealPhoto): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).put(photo)
  await txDone(tx)
  db.close()
}

export async function deleteMealPhoto(id: string): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).delete(id)
  await txDone(tx)
  db.close()
}

export async function deleteAllMealPhotos(): Promise<void> {
  const db = await openDb()
  const tx = db.transaction(STORE, 'readwrite')
  tx.objectStore(STORE).clear()
  await txDone(tx)
  db.close()
}

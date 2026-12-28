/** In-memory localStorage so signed-out store tests never touch a real browser profile. */
const memory = new Map<string, string>()

const storage: Storage = {
  getItem: (key) => memory.get(key) ?? null,
  setItem: (key, value) => {
    memory.set(String(key), String(value))
  },
  removeItem: (key) => {
    memory.delete(String(key))
  },
  clear: () => memory.clear(),
  key: (index) => [...memory.keys()][index] ?? null,
  get length() {
    return memory.size
  },
}

Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true })

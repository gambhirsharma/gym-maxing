/** What to aim for on one machine. */
export type Target = { sets: number; reps: number }
/** Targets the user has changed, by exercise code. */
export type Targets = Record<string, Target>

export const DEFAULT_TARGET: Target = { sets: 3, reps: 10 }

/** Cardio is one easy block, not three strength sets. */
export const EXTRA_TARGETS: Record<string, Target> = {
  G01: { sets: 1, reps: 20 },
}
export const TARGET_MAX: Target = { sets: 10, reps: 100 }

export const targetFor = (targets: Targets, code: string): Target => {
  const t = targets[code] ?? EXTRA_TARGETS[code] ?? DEFAULT_TARGET
  return code.startsWith('G') ? { sets: 1, reps: t.reps } : t
}

const clamp = (n: unknown, max: number) =>
  typeof n === 'number' && Number.isFinite(n) ? Math.min(max, Math.max(1, Math.round(n))) : null

/** Drops anything that isn't a valid target, so damaged data falls back to the default. */
export function normalizeTargets(raw: unknown): Targets {
  const out: Targets = {}
  if (!raw || typeof raw !== 'object') return out
  for (const [code, v] of Object.entries(raw as Record<string, Partial<Target> | null>)) {
    const sets = clamp(v?.sets, TARGET_MAX.sets)
    const reps = clamp(v?.reps, TARGET_MAX.reps)
    if (sets && reps) out[code] = { sets, reps }
  }
  return out
}

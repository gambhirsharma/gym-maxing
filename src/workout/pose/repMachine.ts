/**
 * Hysteresis thresholds for one tracked joint angle.
 * `up` is the angle at the top of the movement, `down` at the bottom.
 * For a squat both are knee angles (up high, down low). For a curl, up is the
 * flexed elbow (low) and down is the extended elbow (high).
 */
export type RepThresholds = {
  up: number
  down: number
  /** Rest position of the cycle. A rep is counted on return to rest after the far side. */
  rest: 'up' | 'down'
}

export type RepPhase = 'rest' | 'away'

export type RepMachineState = {
  phase: RepPhase
  reps: number
  /** True after the first visit to rest, so a start mid-rep does not count. */
  armed: boolean
  /** True once the far side of the cycle has been reached since last rest. */
  reachedFar: boolean
}

export function createRepMachine(): RepMachineState {
  return { phase: 'rest', reps: 0, armed: false, reachedFar: false }
}

function atUp(angle: number, t: RepThresholds): boolean {
  return t.up >= t.down ? angle >= t.up : angle <= t.up
}

function atDown(angle: number, t: RepThresholds): boolean {
  return t.up >= t.down ? angle <= t.down : angle >= t.down
}

function atRest(angle: number, t: RepThresholds): boolean {
  return t.rest === 'up' ? atUp(angle, t) : atDown(angle, t)
}

function atFar(angle: number, t: RepThresholds): boolean {
  return t.rest === 'up' ? atDown(angle, t) : atUp(angle, t)
}

/**
 * Advance the rep machine by one angle sample.
 * Counts a rep only on a full rest → far → rest cycle. Angles in the band
 * between the two thresholds keep the current phase, which is the hysteresis.
 * Non-finite samples are ignored.
 */
export function stepRepMachine(
  state: RepMachineState,
  angle: number,
  thresholds: RepThresholds,
): RepMachineState {
  if (!Number.isFinite(angle)) return state

  if (atRest(angle, thresholds)) {
    const counted = state.armed && state.reachedFar
    return {
      phase: 'rest',
      reps: state.reps + (counted ? 1 : 0),
      armed: true,
      reachedFar: false,
    }
  }

  if (atFar(angle, thresholds)) {
    return {
      phase: 'away',
      reps: state.reps,
      armed: state.armed,
      reachedFar: state.armed ? true : state.reachedFar,
    }
  }

  return state
}

/** Run a sequence of angles through the machine. Handy for tests and replay. */
export function runRepSequence(
  angles: readonly number[],
  thresholds: RepThresholds,
  initial: RepMachineState = createRepMachine(),
): RepMachineState {
  return angles.reduce((state, angle) => stepRepMachine(state, angle, thresholds), initial)
}

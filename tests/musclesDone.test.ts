import { describe, expect, it } from 'vitest'
import { alreadyDoneLabel, alreadyDoneShort, muscleAlreadyDone, substituteCodes, trainedRegions } from '../src/workout/musclesDone'

const set = (exercise_code: string, reps = 10, duration_min: number | null = null) => ({
  exercise_code, reps, duration_min,
})

describe('muscles already done', () => {
  it('flags an assigned chest machine after a different chest machine was logged', () => {
    const sets = [set('A02')]
    const flag = muscleAlreadyDone('A01', sets)
    expect(flag?.muscles).toEqual(['chest'])
    expect(flag?.via).toEqual(['Pec Deck / Butterfly'])
    expect(alreadyDoneLabel(flag!)).toBe('Chest already done · Pec Deck / Butterfly')
    expect(alreadyDoneShort(flag!)).toBe('Chest already done')
    expect(trainedRegions(sets).has('chestUpper')).toBe(true)
    expect(trainedRegions(sets).has('chestLower')).toBe(true)
  })

  it('treats upper-chest work as covering a machine whose primary is chest', () => {
    const flag = muscleAlreadyDone('A02', [set('A10')])
    expect(flag?.muscles).toEqual(['chest'])
    expect(flag?.via).toEqual(['Incline Dumbbell Press'])
  })

  it('does not flag a machine that already has its own sets', () => {
    expect(muscleAlreadyDone('A01', [set('A01'), set('A02')])).toBeNull()
  })

  it('does not treat assisting muscles as already done', () => {
    // Chest press uses triceps as a helper, not as the main mover.
    expect(muscleAlreadyDone('D11', [set('A01')])).toBeNull()
  })

  it('ignores empty sets, unknown codes, and treadmill time', () => {
    expect(muscleAlreadyDone('A01', [set('A02', 0)])).toBeNull()
    expect(muscleAlreadyDone('A01', [set('ZZZ')])).toBeNull()
    expect(muscleAlreadyDone('E08', [set('G01', 0, 20)])).toBeNull()
    expect(trainedRegions([set('G01', 0, 20)]).size).toBe(0)
  })

  it('still lets the user keep a later planned machine for the same muscle', () => {
    // Flagged, not auto-removed: Push day can keep Butterfly after Chest Press.
    expect(muscleAlreadyDone('A02', [set('A01')])).not.toBeNull()
  })

  it('flags the assigned machine only when a substitute, not another planned machine, trained the muscle', () => {
    const weekly = ['A10', 'A06', 'A02']
    const substitutes = substituteCodes(weekly, [...weekly, 'A01'], ['A10', 'A01'])
    expect(substitutes).toEqual(['A01'])
    expect(muscleAlreadyDone('A02', [set('A10')], substitutes)).toBeNull()
    expect(muscleAlreadyDone('A10', [set('A01')], substitutes)?.via).toEqual(['Vertical Chest Press'])
  })

  it('treats an unplanned log as a substitute, and leaves a moved session on an empty weekday alone', () => {
    expect(substituteCodes(['A10', 'A02'], ['A10', 'A02'], ['A01'])).toEqual(['A01'])
    expect(substituteCodes([], ['A01', 'B23'], ['A01'])).toEqual([])
  })
})

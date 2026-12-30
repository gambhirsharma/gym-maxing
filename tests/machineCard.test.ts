import { describe, expect, it } from 'vitest'
import { MACHINE_IMAGE_FALLBACK, machineImageSrc } from '../src/MachineCard'

describe('machine card image', () => {
  it('uses the exercise drawing when one is set', () => {
    expect(machineImageSrc({ image: '/machines/lat-pulldown.svg' })).toBe('/machines/lat-pulldown.svg')
  })

  it('falls back to the bodyweight drawing when the image is missing or blank', () => {
    expect(machineImageSrc({})).toBe(MACHINE_IMAGE_FALLBACK)
    expect(machineImageSrc({ image: '' })).toBe(MACHINE_IMAGE_FALLBACK)
    expect(machineImageSrc({ image: '   ' })).toBe(MACHINE_IMAGE_FALLBACK)
    expect(MACHINE_IMAGE_FALLBACK).toBe('/machines/bodyweight.svg')
  })
})

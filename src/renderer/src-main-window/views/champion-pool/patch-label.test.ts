import { describe, expect, it } from 'vitest'

import { officialPatch } from './patch-label'

describe('OP.GG patch label', () => {
  it('shows the official patch number for the client number OP.GG reports', () => {
    expect(officialPatch('16.24')).toBe('26.24')
    expect(officialPatch('16.1')).toBe('26.1')
    expect(officialPatch('15.24.1')).toBe('25.24.1')
  })

  it('keeps a number that is already official or not a patch', () => {
    expect(officialPatch('26.24')).toBe('26.24')
    expect(officialPatch('latest')).toBe('latest')
    expect(officialPatch('16')).toBe('16')
    expect(officialPatch('.24')).toBe('.24')
  })
})

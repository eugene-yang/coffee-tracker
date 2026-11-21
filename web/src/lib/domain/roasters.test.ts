import { describe, expect, it } from 'vitest'
import { matchRoaster, roasterCore } from './roasters'
import type { Roaster } from './types'

const base = { created_at: '', updated_at: '', deleted_at: null }
const r = (id: string, name: string, aliases: string[] | null = null): Roaster => ({ ...base, id, name, aliases })
const roasters = [
  r('leaves', 'LEAVES COFFEE ROASTERS'),
  r('dak', 'DAK COFFEE ROASTERS'),
  r('dog', 'The Naughty Dog'),
  r('onyx', 'Onyx Coffee Lab', ['Onyx']),
  r('kolibri', 'Kolibri Coffee Roasters'),
  r('chuan', '川咖啡'),
]
const match = (name: string) => matchRoaster(name, roasters)?.id

describe('roasterCore', () => {
  it('keeps only the distinctive words', () => {
    expect(roasterCore('The Naughty Dog s.r.o.')).toBe('naughty dog')
    expect(roasterCore('DAK COFFEE ROASTERS')).toBe('dak')
    expect(roasterCore('Coffee Roasters')).toBe('coffee roasters') // nothing distinctive: keep it all
    expect(roasterCore('川咖啡')).toBe('川')
  })
})

describe('matchRoaster', () => {
  it('unifies spellings of a roaster already in the inventory', () => {
    expect(match('LEAVES COFFEE')).toBe('leaves')
    expect(match('Leaves Coffee Roasters')).toBe('leaves')
    expect(match('DAK')).toBe('dak')
    expect(match('The Naughty Dog s.r.o.')).toBe('dog')
    expect(match('Kolibri Coffee Roaster')).toBe('kolibri')
    expect(match('Kolbri Coffee')).toBe('kolibri') // one typo in a longer name
    expect(match('onyx')).toBe('onyx') // alias
    expect(match('川咖啡烘焙')).toBe('chuan')
  })

  it('leaves different roasters alone', () => {
    expect(match('DOK Coffee')).toBeUndefined() // short names must match exactly
    expect(match('Leaf Coffee')).toBeUndefined()
    expect(match('Sey Coffee')).toBeUndefined()
    expect(match('Onyx Roastery Lab Two')).toBeUndefined()
  })
})

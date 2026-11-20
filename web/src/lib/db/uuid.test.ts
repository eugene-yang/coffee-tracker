import { describe, expect, it } from 'vitest'
import { stableId, uuidv7 } from './uuid'

describe('uuidv7', () => {
  it('is a version 7 UUID', () => {
    expect(uuidv7()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
  })

  it('sorts by creation time', () => {
    const ids = [1_700_000_000_000, 1_700_000_000_001, 1_800_000_000_000].map((t) => uuidv7(t))
    expect([...ids].sort()).toEqual(ids)
  })
})

describe('stableId', () => {
  it('is a deterministic version 8 UUID', () => {
    expect(stableId('roaster:onyx')).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/)
    expect(stableId('roaster:onyx')).toBe(stableId('roaster:onyx'))
    expect(stableId('roaster:onyx')).not.toBe(stableId('roaster:onyx '))
  })
})

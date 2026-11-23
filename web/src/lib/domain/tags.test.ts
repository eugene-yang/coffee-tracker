import { describe, expect, it } from 'vitest'
import { knownTags, tidyTag, toggleBagTag } from './tags'

const bag = (tags: string[] | null, deleted_at: string | null = null) => ({ tags, deleted_at })

describe('bag tags', () => {
  it('lists tags in use, most used first, then the suggestions not used yet', () => {
    expect(knownTags([])).toEqual(['Everyday', 'Precious'])
    expect(knownTags([bag(['Gift', 'Everyday']), bag(['Gift']), bag(null), bag(['Old'], '2026-01-01')])).toEqual([
      'Gift',
      'Everyday',
      'Precious',
    ])
  })

  it('keeps one spelling per tag', () => {
    expect(tidyTag('  everyday ', ['Everyday', 'Precious'])).toBe('Everyday')
    expect(tidyTag('Birthday   gift', ['Everyday'])).toBe('Birthday gift')
  })

  it('adds or removes a tag', () => {
    expect(toggleBagTag(null, 'Precious')).toEqual(['Precious'])
    expect(toggleBagTag(['Precious', 'Gift'], 'precious')).toEqual(['Gift'])
  })
})

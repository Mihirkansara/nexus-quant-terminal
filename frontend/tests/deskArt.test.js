import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { deskArt } from '../src/lib/deskArt.js'

// desks.js imports icons, so the ids are read from its text.
const ids = [...readFileSync(new URL('../src/desks.js', import.meta.url), 'utf8').matchAll(/\{ id: '(\w+)',\s+group:/g)].map(m => m[1])

test('every desk has its own valid engraving and formula', () => {
  assert.ok(ids.length >= 30)
  const seen = new Set()
  for (const id of ids) {
    const { line, fine, formula } = deskArt(id)
    const d = [...line, ...fine].join('')
    assert.ok(formula, `${id} has no formula`)
    assert.doesNotMatch(d, /NaN|Infinity|undefined/, id)
    assert.ok(!seen.has(d), `${id} repeats another drawing`)
    seen.add(d)
  }
})

import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { METHODS, ringPath, ringRadii } from '../src/lib/methods.js'

const desks = readFileSync(new URL('../src/desks.js', import.meta.url), 'utf8')

test('papers run in year order and point at real desks', () => {
  METHODS.forEach((m, i) => {
    assert.ok(!i || METHODS[i - 1].year <= m.year, m.who)
    assert.ok(desks.includes(`{ id: '${m.desk}',`), `${m.who}: ${m.desk}`)
    assert.ok(m.formula && m.what)
  })
})

test('rings are valid, stay on the plate and never cross', () => {
  const radii = ringRadii()
  radii.forEach((r, i) => {
    assert.ok(r >= 80 && r <= 292.001)
    if (i) assert.ok(r - radii[i - 1] > 10.2, `${METHODS[i].who} is ${r - radii[i - 1]} from its neighbour`)
    for (const side of [1, -1]) assert.doesNotMatch(ringPath(METHODS[i], r, side), /NaN|Infinity/)
  })
})

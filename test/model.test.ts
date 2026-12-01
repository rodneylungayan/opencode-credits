import assert from "node:assert/strict"
import { test } from "node:test"
import { lowest, numberRecord, sortRows, thresholds, unwrap } from "../src/model.ts"
import type { AccountRow } from "../src/types.ts"

const row = (provider: string, pctLeft?: number, windows?: { name: string; pctLeft: number }[]): AccountRow => ({
  id: provider,
  integrationID: provider,
  provider,
  label: provider,
  source: "credential",
  status: "ok",
  pctLeft,
  windows,
})

test("sorts lowest percentage first and rows without one last", () => {
  const sorted = sortRows([row("b", 80), row("none"), row("a", 20), row("w", 90, [{ name: "weekly", pctLeft: 5 }])])
  assert.deepEqual(sorted.map((item) => item.provider), ["w", "a", "b", "none"])
})

test("lowest picks the account closest to running out and its level", () => {
  const found = lowest([row("a", 50), row("b", 8)], 30, 10)!
  assert.equal(found.row.provider, "b")
  assert.equal(found.level, "bad")
  assert.equal(found.label, "b 8% left")
  assert.equal(lowest([row("none")], 30, 10), undefined)
})

test("unwrap accepts wrapped and bare payloads", () => {
  assert.deepEqual(unwrap({ data: { a: 1 } }), { a: 1 })
  assert.deepEqual(unwrap({ a: 1 }), { a: 1 })
  assert.equal(unwrap(undefined), undefined)
})

test("option helpers ignore bad values", () => {
  assert.deepEqual(numberRecord({ a: 1, b: "x", c: Number.NaN }), { a: 1 })
  assert.deepEqual(thresholds({ warnAt: 40 }), { warnAt: 40, badAt: 10 })
})

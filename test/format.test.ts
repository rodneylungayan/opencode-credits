import assert from "node:assert/strict"
import { test } from "node:test"
import { bar, formatAmount, formatReset, level, worstPct } from "../src/format.ts"
import type { AccountRow } from "../src/types.ts"

test("bar clamps and fills proportionally", () => {
  assert.equal(bar(50, 10), "█████░░░░░")
  assert.equal(bar(-5, 4), "░░░░")
  assert.equal(bar(500, 4), "████")
})

test("levels use the warning thresholds", () => {
  assert.equal(level(80), "good")
  assert.equal(level(25), "warn")
  assert.equal(level(5), "bad")
  assert.equal(level(undefined), "muted")
})

test("amounts and resets read naturally", () => {
  assert.equal(formatAmount(8.5, "USD"), "$8.50")
  assert.equal(formatAmount(120, "USD"), "$120")
  assert.equal(formatReset(1_000 + 90 * 60_000, 1_000), "resets in 1h 30m")
  assert.equal(formatReset(500, 1_000), "resetting")
})

test("worstPct picks the lowest window", () => {
  const row = { pctLeft: 90, windows: [{ name: "5h", pctLeft: 88 }, { name: "weekly", pctLeft: 13 }] } as AccountRow
  assert.equal(worstPct(row), 13)
})

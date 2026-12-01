import assert from "node:assert/strict"
import { test } from "node:test"
import { lowest, numberRecord, providerPill, sortRows, thresholds, unwrap } from "../src/model.ts"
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

const acct = (integrationID: string, over: Partial<AccountRow> = {}): AccountRow => ({
  id: `${integrationID}:${over.label ?? "a"}`,
  integrationID,
  provider: integrationID.toUpperCase(),
  label: "a",
  source: "credential",
  status: "ok",
  ...over,
})

test("the session pill follows the provider of the model in use", () => {
  const rows = [acct("openai", { pctLeft: 13 }), acct("claude-agent", { pctLeft: 52 })]
  assert.equal(providerPill(rows, "claude-agent", 30, 10)!.label, "CLAUDE-AGENT 52% left")
  assert.equal(providerPill(rows, "openai", 30, 10)!.level, "warn")
  assert.equal(providerPill(rows, "openai", 30, 10)!.kind, "pct")
})

test("no pill for a provider with no connection, or when there is no model yet", () => {
  assert.equal(providerPill([acct("openai", { pctLeft: 13 })], "xai", 30, 10), undefined)
  assert.equal(providerPill([acct("openai", { pctLeft: 13 })], undefined, 30, 10), undefined)
})

test("a provider with no limit data says so honestly and never shows a percentage", () => {
  const pill = providerPill([acct("xai", { status: "unsupported" })], "xai", 30, 10)!
  assert.equal(pill.label, "XAI: no limit data")
  assert.equal(pill.kind, "no-data")
  assert.equal(pill.level, "muted")
  assert.doesNotMatch(pill.label, /\d+\s*%/)
})

test("with several accounts the pill follows the active one, never another account's numbers", () => {
  const rows = [
    acct("openai", { label: "Company", pctLeft: 13, active: true }),
    acct("openai", { label: "Personal", status: "unverified", active: false }),
  ]
  assert.equal(providerPill(rows, "openai", 30, 10)!.label, "OPENAI 13% left")

  // If the personal account is the one in use, the pill warns instead of borrowing the company's 13%.
  const swapped = [
    acct("openai", { label: "Company", pctLeft: 13, active: false }),
    acct("openai", { label: "Personal", status: "unverified", active: true }),
  ]
  const pill = providerPill(swapped, "openai", 30, 10)!
  assert.equal(pill.kind, "unconfirmed")
  assert.doesNotMatch(pill.label, /\d+\s*%/)
})

test("several accounts and no way to tell which is active gives an honest 'which account?'", () => {
  const rows = [acct("openai", { label: "A", pctLeft: 80 }), acct("openai", { label: "B", pctLeft: 5 })]
  const pill = providerPill(rows, "openai", 30, 10)!
  assert.equal(pill.kind, "unclear")
  assert.doesNotMatch(pill.label, /\d+\s*%/)
})

test("read failures show as 'can't read', not as zero", () => {
  assert.equal(providerPill([acct("openai", { status: "error", message: "x" })], "openai", 30, 10)!.kind, "unreadable")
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

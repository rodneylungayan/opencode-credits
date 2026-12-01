import assert from "node:assert/strict"
import { test } from "node:test"
import { byProvider, formatTokens, withFallbackBudgets, type StatsLike } from "../src/usage.ts"
import type { AccountRow } from "../src/types.ts"

const tokens = (input: number, output: number) => ({ input, output, reasoning: 0, cache: { read: 0, write: 0 } })

const stats: StatsLike = {
  sessions: 3,
  prompts: 9,
  steps: 30,
  cost: 12,
  tokens: tokens(1000, 500),
  models: [
    { model: { providerID: "anthropic", id: "sonnet" }, steps: 10, cost: 8, tokens: tokens(600, 200) },
    { model: { providerID: "anthropic", id: "haiku" }, steps: 5, cost: 1, tokens: tokens(100, 50) },
    { model: { providerID: "openai", id: "gpt" }, steps: 15, cost: 3, tokens: tokens(300, 250) },
  ],
}

test("groups usage by provider, biggest spender first, models sorted inside", () => {
  const providers = byProvider(stats)
  assert.deepEqual(providers.map((provider) => provider.providerID), ["anthropic", "openai"])
  assert.equal(providers[0]!.cost, 9)
  assert.equal(providers[0]!.steps, 15)
  assert.deepEqual(providers[0]!.models.map((model) => model.id), ["sonnet", "haiku"])
  assert.deepEqual(byProvider(undefined), [])
})

const unsupported = (integrationID: string): AccountRow => ({
  id: `${integrationID}:c1`,
  integrationID,
  provider: integrationID,
  label: "x",
  source: "credential",
  status: "unsupported",
})

test("fallback budget turns OpenCode spend into a percentage", () => {
  const [row] = withFallbackBudgets([unsupported("anthropic")], stats, { anthropic: 30 })
  assert.equal(row!.remaining, 21)
  assert.equal(row!.pctLeft, 70)
  assert.equal(row!.pctBasis, "budget")
})

test("without a budget the row shows spend only and no percentage", () => {
  const [row] = withFallbackBudgets([unsupported("openai")], stats, {})
  assert.equal(row!.pctLeft, undefined)
  assert.match(row!.note ?? "", /\$3\.00/)
})

test("a budget per connection beats a per-provider budget, overspend floors at zero", () => {
  const [row] = withFallbackBudgets([unsupported("anthropic")], stats, { anthropic: 100, "anthropic:c1": 5 })
  assert.equal(row!.pctLeft, 0)
})

test("rows that already have real data are untouched", () => {
  const ok: AccountRow = { ...unsupported("anthropic"), status: "ok", pctLeft: 42 }
  assert.equal(withFallbackBudgets([ok], stats, { anthropic: 1 })[0]!.pctLeft, 42)
})

test("token counts abbreviate", () => {
  assert.equal(formatTokens(950), "950")
  assert.equal(formatTokens(12_500), "12.5k")
  assert.equal(formatTokens(3_200_000), "3.2M")
})

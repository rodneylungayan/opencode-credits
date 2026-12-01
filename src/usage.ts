import { clampPct } from "./format.ts"
import type { AccountRow } from "./types.ts"

/** The slice of `experimental.session.stats` this plugin reads. */
export interface StatsLike {
  sessions: number
  prompts: number
  steps: number
  cost: number
  tokens: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }
  models: ReadonlyArray<{
    model: { providerID: string; id: string }
    steps: number
    cost: number
    tokens: { input: number; output: number; reasoning: number; cache: { read: number; write: number } }
  }>
}

export interface ProviderUsage {
  providerID: string
  cost: number
  steps: number
  tokens: number
  models: { id: string; cost: number; steps: number; tokens: number }[]
}

export function totalTokens(tokens: StatsLike["tokens"]): number {
  return tokens.input + tokens.output + tokens.reasoning + tokens.cache.read + tokens.cache.write
}

export function byProvider(stats: StatsLike | undefined): ProviderUsage[] {
  const map = new Map<string, ProviderUsage>()
  for (const entry of stats?.models ?? []) {
    const providerID = entry.model.providerID
    const current = map.get(providerID) ?? { providerID, cost: 0, steps: 0, tokens: 0, models: [] }
    const tokens = totalTokens(entry.tokens)
    current.cost += entry.cost
    current.steps += entry.steps
    current.tokens += tokens
    current.models.push({ id: entry.model.id, cost: entry.cost, steps: entry.steps, tokens })
    map.set(providerID, current)
  }
  return [...map.values()]
    .map((provider) => ({ ...provider, models: provider.models.sort((a, b) => b.cost - a.cost || b.tokens - a.tokens) }))
    .sort((a, b) => b.cost - a.cost || b.tokens - a.tokens)
}

export function formatTokens(value: number): string {
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}k`
  return String(Math.round(value))
}

/**
 * Rows with no balance API get a percentage only when the user gave a budget. The spend comes from OpenCode's own
 * records, so it covers usage through OpenCode, not usage elsewhere.
 */
export function withFallbackBudgets(
  rows: readonly AccountRow[],
  monthly: StatsLike | undefined,
  budgets: Record<string, number>,
): AccountRow[] {
  const spent = new Map(byProvider(monthly).map((provider) => [provider.providerID, provider.cost]))
  return rows.map((row) => {
    if (row.status !== "unsupported") return row
    const budget = budgets[row.id] ?? budgets[row.integrationID]
    const used = spent.get(row.integrationID) ?? 0
    if (!budget || budget <= 0) {
      return { ...row, unit: "USD", note: `Spent via OpenCode (30d): $${used.toFixed(2)}. Set a budget to see % left.` }
    }
    const remaining = Math.max(0, budget - used)
    return {
      ...row,
      unit: "USD",
      remaining,
      total: budget,
      pctLeft: clampPct((remaining / budget) * 100),
      pctBasis: "budget",
      note: `Budget $${budget} minus $${used.toFixed(2)} spent via OpenCode in the last 30 days.`,
    }
  })
}

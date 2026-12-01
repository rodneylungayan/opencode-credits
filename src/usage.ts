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
  const providers = new Map(byProvider(monthly).map((provider) => [provider.providerID, provider]))
  const accounts = new Map<string, number>()
  for (const row of rows) accounts.set(row.integrationID, (accounts.get(row.integrationID) ?? 0) + 1)
  return rows.map((row) => {
    // Only rows without trustworthy limit data get activity. Rows with real numbers are left exactly as they are.
    if (row.status !== "unsupported" && row.status !== "unverified") return row
    const used = providers.get(row.integrationID)
    const activity = {
      days: 30,
      steps: used?.steps ?? 0,
      tokens: used?.tokens ?? 0,
      cost: used?.cost ?? 0,
      // OpenCode records activity per provider, so with several accounts it cannot be split between them.
      ...((accounts.get(row.integrationID) ?? 1) > 1 ? { shared: true } : {}),
    }

    // A budget only makes sense for providers that bill by use. Unverified rows never get a percentage.
    const budget = row.status === "unsupported" ? (budgets[row.id] ?? budgets[row.integrationID]) : undefined
    if (!budget || budget <= 0) return { ...row, activity }

    const remaining = Math.max(0, budget - activity.cost)
    return {
      ...row,
      activity,
      unit: "USD",
      remaining,
      total: budget,
      pctLeft: clampPct((remaining / budget) * 100),
      pctBasis: "budget",
      note: `Your budget of $${budget} minus $${activity.cost.toFixed(2)} recorded by OpenCode in the last 30 days.`,
    }
  })
}

export function describeActivity(activity: AccountRow["activity"]): string {
  if (!activity) return ""
  if (activity.steps === 0) return `Nothing recorded by OpenCode in the last ${activity.days} days.`
  const cost = activity.cost > 0 ? ` · $${activity.cost.toFixed(2)}` : ""
  const scope = activity.shared ? " (all accounts on this provider)" : ""
  return `Last ${activity.days} days in OpenCode${scope}: ${activity.steps} steps · ${formatTokens(activity.tokens)} tokens${cost}`
}

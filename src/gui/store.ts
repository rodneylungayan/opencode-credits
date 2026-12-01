import { createSignal } from "solid-js"
import { Credits } from "../rpc.ts"
import type { BalancesOutput } from "../types.ts"
import { DAY, numberRecord, PERIODS, sortRows, thresholds, unwrap } from "../model.ts"
import { withFallbackBudgets, type StatsLike } from "../usage.ts"

export interface Limits {
  go?: Record<"rolling" | "weekly" | "monthly", { percent: number; limited: boolean; resetsAt: number } | undefined>
  budgets: { id: string; limit: number; spent: number; resetsAt: number }[]
  workspace?: { name?: string }
}

/** The part of the plugin context this store needs. `client` is read on every call because it changes on restart. */
export interface StoreContext {
  readonly client: any
  readonly options: Record<string, unknown>
}

/** One store per window, shared by the panel and the titlebar pill so they never fetch twice. */
export function createCreditsStore(ctx: StoreContext) {
  const { warnAt, badAt } = thresholds(ctx.options)
  const budgets = numberRecord(ctx.options.budgets)

  const [balances, setBalances] = createSignal<BalancesOutput>()
  const [monthly, setMonthly] = createSignal<StatsLike>()
  const [stats, setStats] = createSignal<StatsLike>()
  const [limits, setLimits] = createSignal<Limits>()
  const [period, setPeriodSignal] = createSignal(1)
  const [error, setError] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)

  async function loadStats(index: number) {
    const to = Date.now()
    const response = await ctx.client.experimental.session.stats({ from: to - PERIODS[index]!.ms, to, tools: "none" })
    setStats(unwrap<StatsLike>(response))
  }

  async function refresh(force = false) {
    setLoading(true)
    setError(undefined)
    try {
      const to = Date.now()
      const [credits, month, limit] = await Promise.allSettled([
        ctx.client.rpc(Credits).balances({ refresh: force }),
        ctx.client.experimental.session.stats({ from: to - 30 * DAY, to, tools: "none" }),
        ctx.client.experimental.usage?.limits?.(),
      ])
      if (credits.status === "fulfilled") setBalances(credits.value as BalancesOutput)
      else setError(`Could not load balances: ${(credits.reason as Error)?.message ?? credits.reason}`)
      if (month.status === "fulfilled") setMonthly(unwrap<StatsLike>(month.value))
      if (limit.status === "fulfilled") setLimits(unwrap<Limits | null>(limit.value) ?? undefined)
      await loadStats(period()).catch(() => undefined)
    } finally {
      setLoading(false)
    }
  }

  function setPeriod(index: number) {
    setPeriodSignal(index)
    void loadStats(index).catch(() => undefined)
  }

  const rows = () => {
    const data = balances()
    return data ? sortRows(withFallbackBudgets(data.rows, monthly(), budgets)) : []
  }

  return { warnAt, badAt, balances, rows, stats, limits, period, setPeriod, error, loading, refresh }
}

export type CreditsStore = ReturnType<typeof createCreditsStore>

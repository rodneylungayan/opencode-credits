/** @jsxImportSource @opentui/solid */
import { Plugin } from "@opencode/plugin/tui"
import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import type { Context } from "@opencode/plugin/tui/context"
import { bar, formatAge, formatAmount, formatPct, formatReset, level, type Level } from "./format.ts"
import { COLORS, DAY, lowest, numberRecord, PERIODS, sortRows, thresholds, unwrap } from "./model.ts"
import { Credits } from "./rpc.ts"
import type { AccountRow, BalancesOutput } from "./types.ts"
import { byProvider, describeActivity, formatTokens, totalTokens, withFallbackBudgets, type StatsLike } from "./usage.ts"
import { worstPct } from "./format.ts"

interface Limits {
  go?: Record<"rolling" | "weekly" | "monthly", { percent: number; limited: boolean; resetsAt: number } | undefined>
  budgets: { id: string; limit: number; spent: number; resetsAt: number }[]
  workspace?: { name?: string }
}

function Page(props: { context: Context }) {
  const context = props.context
  const { warnAt, badAt } = thresholds(context.options)
  const budgets = numberRecord(context.options.budgets)

  const [tab, setTab] = createSignal<"credits" | "usage">("credits")
  const [period, setPeriod] = createSignal(1)
  const [balances, setBalances] = createSignal<BalancesOutput>()
  const [monthly, setMonthly] = createSignal<StatsLike>()
  const [stats, setStats] = createSignal<StatsLike>()
  const [limits, setLimits] = createSignal<Limits>()
  const [error, setError] = createSignal<string>()
  const [loading, setLoading] = createSignal(false)

  async function loadStats(index: number) {
    const to = Date.now()
    const range = PERIODS[index]!
    const response = await context.client.experimental.session.stats({ from: to - range.ms, to, tools: "none" } as never)
    setStats(unwrap<StatsLike>(response))
  }

  async function refresh(force: boolean) {
    setLoading(true)
    setError(undefined)
    try {
      const to = Date.now()
      const [credits, month, limit] = await Promise.allSettled([
        context.client.rpc(Credits).balances({ refresh: force }),
        context.client.experimental.session.stats({ from: to - 30 * DAY, to, tools: "none" } as never),
        (context.client.experimental as any).usage?.limits?.(),
      ])
      if (credits.status === "fulfilled") setBalances(credits.value as unknown as BalancesOutput)
      else setError(`Could not load balances: ${(credits.reason as Error)?.message ?? credits.reason}`)
      if (month.status === "fulfilled") setMonthly(unwrap<StatsLike>(month.value))
      if (limit.status === "fulfilled") setLimits((unwrap<Limits | null>(limit.value) as Limits | null) ?? undefined)
      await loadStats(period()).catch(() => undefined)
    } finally {
      setLoading(false)
    }
  }

  const rows = createMemo(() => {
    const data = balances()
    if (!data) return []
    return sortRows(withFallbackBudgets(data.rows, monthly(), budgets))
  })

  const providers = createMemo(() => byProvider(stats()))
  const color = (pct: number | undefined) => COLORS[level(pct, warnAt, badAt)]

  onMount(() => {
    void refresh(false)
    const timer = setInterval(() => void refresh(false), 5 * 60_000)
    onCleanup(() => clearInterval(timer))
  })

  context.keymap.layer(() => ({
    mode: "global",
    priority: 20,
    commands: [
      { bind: "r", run: () => void refresh(true) },
      { bind: "1", run: () => setTab("credits") },
      { bind: "2", run: () => setTab("usage") },
      { bind: "tab", run: () => setTab(tab() === "credits" ? "usage" : "credits") },
      {
        bind: "d",
        run: () => {
          const next = (period() + 1) % PERIODS.length
          setPeriod(next)
          void loadStats(next).catch(() => undefined)
        },
      },
      { bind: "escape", run: () => context.ui.router.navigate({ type: "home" }) },
    ],
  }))

  const header = (title: string, active: boolean) => (
    <text fg={active ? context.theme.text.base : COLORS.muted}>{active ? `[ ${title} ]` : `  ${title}  `}</text>
  )

  const RowView = (row: { row: AccountRow }) => {
    const r = () => row.row
    const who = () => [r().label, r().account && r().account !== r().label ? r().account : undefined].filter(Boolean).join("  ·  ")
    return (
      <box flexDirection="column" marginBottom={1}>
        <text fg={context.theme.text.base}>
          {r().provider}
          <Show when={who()}> — {who()}</Show>
        </text>
        <Show when={r().status === "ok" || r().pctLeft !== undefined}>
          <Show
            when={r().windows?.length}
            fallback={
              <text fg={color(r().pctLeft)}>
                {"  "}
                {r().pctLeft === undefined ? "░".repeat(20) : bar(r().pctLeft!)} {formatPct(r().pctLeft)}
                {r().remaining !== undefined && r().unit
                  ? `   ${formatAmount(r().remaining!, r().unit!)}${r().total ? ` of ${formatAmount(r().total!, r().unit!)}` : ""}`
                  : ""}
              </text>
            }
          >
            <For each={r().windows}>
              {(window) => (
                <text fg={color(window.pctLeft)}>
                  {"  "}
                  {bar(window.pctLeft)} {formatPct(window.pctLeft)}  {window.name}
                  {window.resetsAt ? `  ·  ${formatReset(window.resetsAt)}` : ""}
                </text>
              )}
            </For>
          </Show>
        </Show>
        <Show when={r().status === "error" || r().status === "needs_auth"}>
          <text fg={COLORS.bad}>
            {"  "}
            {r().status === "needs_auth" ? "Sign in needed: " : "Could not read: "}
            {r().message}
          </text>
        </Show>
        <Show when={r().status === "unverified"}>
          <text fg={COLORS.warn}>
            {"  "}⚠ Account not confirmed. {r().message}
          </text>
        </Show>
        <Show when={r().status === "unsupported"}>
          <text fg={COLORS.muted}>
            {"  "}No usage limit data. {r().message}
          </text>
        </Show>
        <Show when={r().note}>
          <text fg={COLORS.muted}>
            {"  "}
            {r().note}
          </text>
        </Show>
        <Show when={r().activity}>
          <text fg={COLORS.muted}>
            {"  "}
            {describeActivity(r().activity)}
          </text>
        </Show>
        <Show when={r().pctBasis === "peak"}>
          <text fg={COLORS.muted}>{"  "}% is measured against the highest balance seen. Set budgets in opencode.json for an exact figure.</text>
        </Show>
        <Show when={r().asOf}>
          <text fg={COLORS.muted}>
            {"  "}as of {formatAge(r().asOf)}
          </text>
        </Show>
      </box>
    )
  }

  const meter = (name: string, value?: { percent: number; limited: boolean; resetsAt: number }) => (
    <Show when={value}>
      <text fg={color(100 - value!.percent)}>
        {"  "}
        {bar(100 - value!.percent)} {formatPct(100 - value!.percent)}  {name}  ·  {formatReset(value!.resetsAt)}
        {value!.limited ? "  · LIMIT REACHED" : ""}
      </text>
    </Show>
  )

  return (
    <box flexDirection="column" padding={1}>
      <box flexDirection="row">
        {header("1 Credits", tab() === "credits")}
        {header("2 Usage", tab() === "usage")}
        <text fg={COLORS.muted}>
          {"   "}r refresh · tab switch · d period · esc close{loading() ? "   · loading…" : ""}
        </text>
      </box>
      <text fg={COLORS.muted}> </text>
      <Show when={error()}>
        <text fg={COLORS.bad}>{error()}</text>
      </Show>

      <Show when={tab() === "credits"}>
        <Show when={balances()} fallback={<text fg={COLORS.muted}>Loading your connected providers…</text>}>
          <Show when={rows().length === 0}>
            <text fg={COLORS.muted}>No connected providers found. Connect one with /connect.</text>
          </Show>
          <For each={rows()}>{(row) => <RowView row={row} />}</For>
          <Show when={limits()?.go}>
            <text fg={context.theme.text.base}>OpenCode plan{limits()?.workspace?.name ? ` — ${limits()!.workspace!.name}` : ""}</text>
            {meter("rolling", limits()?.go?.rolling)}
            {meter("weekly", limits()?.go?.weekly)}
            {meter("monthly", limits()?.go?.monthly)}
          </Show>
          <text fg={COLORS.muted}>Updated {formatAge(balances()?.generatedAt)}</text>
        </Show>
      </Show>

      <Show when={tab() === "usage"}>
        <text fg={context.theme.text.base}>
          Spend through OpenCode, last {PERIODS[period()]!.key}   (press d to change)
        </text>
        <Show when={stats()} fallback={<text fg={COLORS.muted}>Loading usage…</text>}>
          <text fg={COLORS.muted}>
            {stats()!.sessions} sessions · {stats()!.prompts} prompts · {stats()!.steps} steps · ${stats()!.cost.toFixed(2)} ·{" "}
            {formatTokens(totalTokens(stats()!.tokens))} tokens
          </text>
          <text fg={COLORS.muted}> </text>
          <For each={providers()}>
            {(provider) => (
              <box flexDirection="column" marginBottom={1}>
                <text fg={context.theme.text.base}>
                  {provider.providerID}  ${provider.cost.toFixed(2)}  ·  {formatTokens(provider.tokens)} tokens  ·  {provider.steps} steps
                </text>
                <For each={provider.models.slice(0, 5)}>
                  {(model) => (
                    <text fg={COLORS.muted}>
                      {"  "}
                      {model.id}  ${model.cost.toFixed(2)}  ·  {formatTokens(model.tokens)}
                    </text>
                  )}
                </For>
              </box>
            )}
          </For>
          <Show when={providers().length === 0}>
            <text fg={COLORS.muted}>No usage recorded in this period.</text>
          </Show>
        </Show>
        <Show when={limits()?.budgets?.length}>
          <text fg={context.theme.text.base}>OpenCode budgets</text>
          <For each={limits()!.budgets}>
            {(budget) => {
              const left = () => (budget.limit > 0 ? ((budget.limit - budget.spent) / budget.limit) * 100 : undefined)
              return (
                <text fg={color(left())}>
                  {"  "}
                  {bar(left() ?? 0)} {formatPct(left())}  ${budget.spent.toFixed(2)} of ${budget.limit.toFixed(2)}  ·  {formatReset(budget.resetsAt)}
                </text>
              )
            }}
          </For>
        </Show>
      </Show>
    </box>
  )
}

export default Plugin.define({
  id: "opencode-credits.tui",
  setup(context) {
    const unregister = context.ui.router.register({
      name: "credits",
      render: () => <Page context={context} />,
    })

    const open = () => context.ui.router.navigate({ type: "plugin", name: "credits" })
    context.keymap.layer(() => ({
      mode: "global",
      commands: [
        {
          id: "opencode-credits.open",
          title: "Credits and usage",
          description: "Show credits left per provider account and OpenCode usage",
          group: "Credits",
          palette: true,
          slash: { name: "credits", aliases: ["usage"] },
          run: open,
        },
      ],
    }))

    // Quiet heads-up on the home screen when any account is running low.
    const stopStatus = context.ui.slot({
      append: "home.footer.status",
      render: () => <StatusLine context={context} />,
    })

    return () => {
      unregister()
      stopStatus()
    }
  },
})

function StatusLine(props: { context: Context }) {
  const [text, setText] = createSignal<{ message: string; level: Level }>()
  const { warnAt, badAt } = thresholds(props.context.options)

  async function check() {
    try {
      const data = (await props.context.client.rpc(Credits).balances({})) as unknown as BalancesOutput
      const low = lowest(data.rows, warnAt, badAt)
      setText(low ? { message: low.label, level: low.level } : undefined)
    } catch {
      setText(undefined)
    }
  }

  onMount(() => {
    void check()
    const timer = setInterval(() => void check(), 5 * 60_000)
    onCleanup(() => clearInterval(timer))
  })

  return (
    <Show when={text()}>
      <text fg={COLORS[text()!.level]}>{text()!.message}  </text>
    </Show>
  )
}

/**
 * Made-up data for the demo page and the README screenshots. None of it comes from a real account.
 * Emails use the reserved example.com domain.
 */
import type { AccountRow, BalancesOutput } from "../src/types.ts"
import type { StatsLike } from "../src/usage.ts"

const minute = 60_000
const hour = 60 * minute

export function sampleBalances(now = Date.now()): BalancesOutput {
  const rows: AccountRow[] = [
    {
      id: "claude-agent:work",
      integrationID: "claude-agent",
      provider: "Claude Agent",
      label: "Work",
      account: "you@work.example.com",
      source: "credential",
      status: "ok",
      adapter: "claude",
      unit: "percent",
      pctLeft: 54,
      pctBasis: "provider",
      windows: [
        { name: "session", pctLeft: 54, resetsAt: now + 3 * hour + 20 * minute },
        { name: "weekly", pctLeft: 73, resetsAt: now + 3 * 24 * hour + 6 * hour },
      ],
      note: "Read from Claude Code's /usage on this machine.",
      active: true,
    },
    {
      id: "openai:work",
      integrationID: "openai",
      provider: "OpenAI",
      label: "Work",
      account: "you@work.example.com",
      source: "credential",
      status: "ok",
      adapter: "codex",
      unit: "percent",
      pctLeft: 13,
      pctBasis: "provider",
      windows: [
        { name: "5h", pctLeft: 88, resetsAt: now + 4 * hour + 10 * minute },
        { name: "weekly", pctLeft: 13, resetsAt: now + 2 * 24 * hour + 2 * hour },
      ],
      note: "Read from local Codex CLI logs (team plan). Updates when Codex is used.",
      asOf: now - 12 * minute,
      active: true,
    },
    {
      id: "openai:personal",
      integrationID: "openai",
      provider: "OpenAI",
      label: "Personal",
      source: "credential",
      status: "unverified",
      adapter: "codex",
      message:
        "Can't tell which ChatGPT account this is, so no limits are shown. Limits are read from Codex CLI, which is signed in as you@work.example.com, and showing them here could be another account's numbers.",
      active: false,
    },
    {
      id: "openrouter:team",
      integrationID: "openrouter",
      provider: "OpenRouter",
      label: "Team key",
      account: "ci-bots",
      source: "credential",
      status: "ok",
      adapter: "openrouter",
      unit: "USD",
      remaining: 25,
      total: 100,
      pctLeft: 25,
      pctBasis: "provider",
      active: true,
    },
    {
      id: "deepseek:personal",
      integrationID: "deepseek",
      provider: "DeepSeek",
      label: "Personal",
      source: "credential",
      status: "ok",
      adapter: "deepseek",
      unit: "USD",
      remaining: 8.5,
      pctLeft: 25,
      pctBasis: "peak",
      active: true,
    },
    {
      id: "xai:work",
      integrationID: "xai",
      provider: "xAI",
      label: "Work",
      source: "credential",
      status: "ok",
      adapter: "grok",
      unit: "percent",
      pctLeft: 40,
      pctBasis: "provider",
      windows: [{ name: "weekly", pctLeft: 40, resetsAt: now + 4 * 24 * hour }],
      note: "Read from xAI SuperGrok weekly credits.",
      active: true,
    },
    {
      id: "opencode:default",
      integrationID: "opencode",
      provider: "OpenCode",
      label: "Default",
      account: "you@example.com",
      source: "credential",
      status: "unsupported",
      message: "OpenCode plan limits appear in the OpenCode plan card when your workspace has any.",
      active: true,
    },
  ]
  return { rows, generatedAt: now - 20_000 }
}

const t = (input: number, output: number) => ({ input, output, reasoning: 0, cache: { read: Math.round(input * 3), write: Math.round(input * 0.2) } })

/** Usage for a period, scaled so the 24h, 7d and 30d views look like a believable week-to-month. */
export function sampleStats(days: number): StatsLike {
  const k = days <= 1 ? 0.18 : days <= 7 ? 1 : 3.6
  const n = (value: number) => Math.round(value * k)
  const models = [
    { model: { providerID: "claude-agent", id: "sonnet" }, steps: n(370), cost: 0, tokens: t(n(1_400_000), n(210_000)) },
    { model: { providerID: "claude-agent", id: "opus" }, steps: n(290), cost: 0, tokens: t(n(900_000), n(150_000)) },
    { model: { providerID: "openai", id: "gpt" }, steps: n(430), cost: 0, tokens: t(n(1_800_000), n(260_000)) },
    { model: { providerID: "xai", id: "grok" }, steps: n(400), cost: 18.4 * k, tokens: t(n(2_100_000), n(310_000)) },
    { model: { providerID: "openrouter", id: "mini" }, steps: n(120), cost: 1.7 * k, tokens: t(n(500_000), n(80_000)) },
  ]
  const sum = (pick: (m: (typeof models)[number]) => number) => models.reduce((total, m) => total + pick(m), 0)
  return {
    sessions: n(17),
    prompts: n(152),
    steps: sum((m) => m.steps),
    cost: sum((m) => m.cost),
    tokens: {
      input: sum((m) => m.tokens.input),
      output: sum((m) => m.tokens.output),
      reasoning: 0,
      cache: { read: sum((m) => m.tokens.cache.read), write: sum((m) => m.tokens.cache.write) },
    },
    models,
  }
}

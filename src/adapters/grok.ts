import type { Adapter, AdapterResult } from "../types.ts"
import { bearer, getJson, num, obj } from "./http.ts"

/** SuperGrok / Headless weekly credits. Same host the Grok CLI uses for billing. */
export const GROK_BILLING_URL = "https://cli-chat-proxy.grok.com/v1/billing?format=credits"

function instant(value: unknown): number | undefined {
  if (typeof value === "number" && Number.isFinite(value) && value > 0) {
    return value < 1e12 ? value * 1000 : value
  }
  if (typeof value === "string" && value.trim()) {
    const ms = Date.parse(value)
    return Number.isFinite(ms) ? ms : undefined
  }
  return undefined
}

function clampPct(value: number): number {
  return Math.max(0, Math.min(100, value))
}

function usedToLeft(used: number): number {
  return clampPct(100 - used)
}

/** Turn a Grok billing JSON body into % left. Exported for tests. The payload reports usage, so we convert to left. */
export function parseGrokBilling(body: unknown): AdapterResult {
  const root = obj(body)
  const config = Object.keys(obj(root.config)).length ? obj(root.config) : root
  const period = obj(config.currentPeriod)
  const resetsAt =
    instant(period.end) ?? instant(config.billingPeriodEnd) ?? instant(config.periodEnd) ?? instant(root.resetsAt)

  let used =
    num(config.creditUsagePercent) ?? num(config.usagePercent) ?? num(config.percent) ?? num(root.creditUsagePercent)

  let remaining = num(config.remainingCredits) ?? num(config.creditsRemaining) ?? num(config.remaining)
  let total = num(config.totalCredits) ?? num(config.creditLimit) ?? num(config.total)

  const products = config.productUsage
  if (Array.isArray(products) && products.length > 0) {
    const first = obj(products[0])
    if (used === undefined) used = num(first.usagePercent) ?? num(first.creditUsagePercent)
    if (remaining === undefined) remaining = num(first.remainingCredits) ?? num(first.remaining)
    if (total === undefined) total = num(first.totalCredits) ?? num(first.creditLimit)
  }

  if (used === undefined && remaining !== undefined && total !== undefined && total > 0) {
    used = ((total - remaining) / total) * 100
  }

  if (used === undefined) throw new Error("Unexpected response from xAI SuperGrok billing")

  const pctLeft = usedToLeft(used)

  return {
    unit: remaining !== undefined || total !== undefined ? "credits" : "percent",
    remaining,
    total,
    pctLeft,
    resetsAt,
    windows: [{ name: "weekly", pctLeft, resetsAt }],
    note: "Read from xAI SuperGrok weekly credits.",
  }
}

export const grok: Adapter = {
  id: "grok",
  integrations: ["xai"],
  accepts: (credential) => credential.type === "oauth",
  async fetch(input) {
    return parseGrokBilling(
      await getJson(input, GROK_BILLING_URL, {
        authorization: `Bearer ${bearer(input.credential)}`,
        "user-agent": "opencode-credits",
      }),
    )
  },
}

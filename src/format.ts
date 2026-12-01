import type { AccountRow, Unit } from "./types.ts"

export function clampPct(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, value))
}

export function bar(pct: number, width = 20): string {
  const filled = Math.round((clampPct(pct) / 100) * width)
  return "█".repeat(filled) + "░".repeat(width - filled)
}

export function formatAmount(value: number, unit: Unit): string {
  switch (unit) {
    case "USD":
      return `$${value.toFixed(value < 10 ? 2 : 0)}`
    case "CNY":
      return `¥${value.toFixed(value < 10 ? 2 : 0)}`
    case "percent":
      return `${value.toFixed(0)}%`
    default:
      return `${value.toFixed(value < 10 ? 2 : 0)} credits`
  }
}

export function formatPct(pct: number | undefined): string {
  return pct === undefined ? "n/a" : `${clampPct(pct).toFixed(0)}% left`
}

export function formatReset(resetsAt: number | undefined, now = Date.now()): string {
  if (!resetsAt) return ""
  const diff = resetsAt - now
  if (diff <= 0) return "resetting"
  const minutes = Math.round(diff / 60_000)
  if (minutes < 60) return `resets in ${minutes}m`
  const hours = Math.floor(minutes / 60)
  if (hours < 48) return `resets in ${hours}h ${minutes % 60}m`
  return `resets in ${Math.round(hours / 24)}d`
}

export function formatAge(timestamp: number | undefined, now = Date.now()): string {
  if (!timestamp) return ""
  const minutes = Math.max(0, Math.round((now - timestamp) / 60_000))
  if (minutes < 1) return "just now"
  if (minutes < 60) return `${minutes}m ago`
  const hours = Math.round(minutes / 60)
  if (hours < 48) return `${hours}h ago`
  return `${Math.round(hours / 24)}d ago`
}

export type Level = "good" | "warn" | "bad" | "muted"

export function level(pct: number | undefined, warnAt = 30, badAt = 10): Level {
  if (pct === undefined) return "muted"
  if (pct <= badAt) return "bad"
  if (pct <= warnAt) return "warn"
  return "good"
}

/** The number to sort and alert on: the lowest percentage across the row and its windows. */
export function worstPct(row: AccountRow): number | undefined {
  const values = [row.pctLeft, ...(row.windows ?? []).map((window) => window.pctLeft)].filter(
    (value): value is number => typeof value === "number",
  )
  return values.length ? Math.min(...values) : undefined
}

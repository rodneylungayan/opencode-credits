import { level, worstPct, type Level } from "./format.ts"
import type { AccountRow } from "./types.ts"

export const DAY = 86_400_000

export const PERIODS = [
  { key: "24h", ms: DAY },
  { key: "7d", ms: 7 * DAY },
  { key: "30d", ms: 30 * DAY },
] as const

export const COLORS: Record<Level, string> = { good: "#4ade80", warn: "#facc15", bad: "#f87171", muted: "#9ca3af" }

/** Client responses may or may not wrap the payload in `{ data }`. Accept both. */
export function unwrap<T>(value: unknown): T | undefined {
  if (value && typeof value === "object" && "data" in value) return (value as { data: T }).data
  return value as T | undefined
}

export function numberRecord(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "number" && Number.isFinite(entry)) out[key] = entry
    }
  }
  return out
}

export function thresholds(options: Record<string, unknown>): { warnAt: number; badAt: number } {
  return {
    warnAt: typeof options.warnAt === "number" ? options.warnAt : 30,
    badAt: typeof options.badAt === "number" ? options.badAt : 10,
  }
}

/** Lowest percentage first so what needs attention is on top. Rows without a percentage go last. */
export function sortRows<T extends AccountRow>(rows: readonly T[]): T[] {
  return [...rows].sort((a, b) => {
    const left = worstPct(a) ?? 1000
    const right = worstPct(b) ?? 1000
    return left - right || a.provider.localeCompare(b.provider)
  })
}

/** The account closest to running out, for a one-line warning. */
export function lowest(rows: readonly AccountRow[], warnAt: number, badAt: number) {
  const entry = sortRows(rows)
    .map((row) => ({ row, pct: worstPct(row) }))
    .find((item): item is { row: AccountRow; pct: number } => item.pct !== undefined)
  if (!entry) return undefined
  return { ...entry, level: level(entry.pct, warnAt, badAt), label: `${entry.row.provider} ${entry.pct.toFixed(0)}% left` }
}

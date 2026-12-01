import { closeSync, openSync, readSync, readdirSync, readFileSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { join } from "node:path"
import type { Adapter, AdapterResult, Window } from "../types.ts"
import { num, obj } from "./http.ts"
import { chatgptAccountId, emailFromJwt } from "./jwt.ts"

const TAIL_BYTES = 512 * 1024

function windowName(minutes: number | undefined, fallback: string): string {
  if (!minutes) return fallback
  if (minutes === 300) return "5h"
  if (minutes === 10080) return "weekly"
  if (minutes % 1440 === 0) return `${minutes / 1440}d`
  if (minutes % 60 === 0) return `${minutes / 60}h`
  return `${minutes}m`
}

/** Pull the newest `rate_limits` object out of Codex session log text. Exported for tests. */
export function parseRateLimits(text: string): { windows: Window[]; plan?: string } | undefined {
  const lines = text.split(/\r?\n/)
  for (let index = lines.length - 1; index >= 0; index--) {
    const line = lines[index]
    if (!line || !line.includes('"rate_limits"')) continue
    let parsed: unknown
    try {
      parsed = JSON.parse(line)
    } catch {
      continue // The first line of a tail read can be cut in half.
    }
    const limits = findRateLimits(parsed)
    if (!limits) continue
    const windows: Window[] = []
    for (const [key, fallback] of [
      ["primary", "short"],
      ["secondary", "long"],
    ] as const) {
      const entry = obj(limits[key])
      const used = num(entry.used_percent)
      if (used === undefined) continue
      const resets = num(entry.resets_at)
      windows.push({
        name: windowName(num(entry.window_minutes), fallback),
        pctLeft: Math.max(0, Math.min(100, 100 - used)),
        resetsAt: resets === undefined ? undefined : resets * 1000,
      })
    }
    if (windows.length) return { windows, plan: typeof limits.plan_type === "string" ? limits.plan_type : undefined }
  }
  return undefined
}

function findRateLimits(value: unknown, depth = 0): Record<string, unknown> | undefined {
  if (depth > 4 || !value || typeof value !== "object") return undefined
  const record = value as Record<string, unknown>
  if (record.rate_limits && typeof record.rate_limits === "object") return record.rate_limits as Record<string, unknown>
  for (const child of Object.values(record)) {
    const found = findRateLimits(child, depth + 1)
    if (found) return found
  }
  return undefined
}

function newestSession(root: string): { path: string; mtime: number }[] {
  const files: { path: string; mtime: number }[] = []
  const walk = (dir: string, depth: number) => {
    let entries: import("node:fs").Dirent[]
    try {
      entries = readdirSync(dir, { withFileTypes: true })
    } catch {
      return
    }
    for (const entry of entries) {
      const full = join(dir, entry.name)
      if (entry.isDirectory() && depth < 4) walk(full, depth + 1)
      else if (entry.isFile() && entry.name.endsWith(".jsonl")) {
        try {
          files.push({ path: full, mtime: statSync(full).mtimeMs })
        } catch {
          /* file vanished */
        }
      }
    }
  }
  walk(root, 0)
  return files.sort((a, b) => b.mtime - a.mtime)
}

function readTail(path: string): string {
  const size = statSync(path).size
  const start = Math.max(0, size - TAIL_BYTES)
  const buffer = Buffer.alloc(size - start)
  const fd = openSync(path, "r")
  try {
    readSync(fd, buffer, 0, buffer.length, start)
  } finally {
    closeSync(fd)
  }
  return buffer.toString("utf8")
}

/** Who Codex CLI is signed in as. Tokens are decoded for these two identifiers only and never returned. */
export function readCodexIdentity(home: string): { email?: string; accountId?: string } {
  try {
    const auth = JSON.parse(readFileSync(join(home, "auth.json"), "utf8")) as {
      tokens?: { id_token?: string; access_token?: string; account_id?: string }
    }
    const tokens = auth.tokens
    return {
      email: emailFromJwt(tokens?.id_token),
      accountId: tokens?.account_id ?? chatgptAccountId(tokens?.id_token) ?? chatgptAccountId(tokens?.access_token),
    }
  } catch {
    return {}
  }
}

export function emailFromAuthFile(home: string): string | undefined {
  return readCodexIdentity(home).email
}

export function readCodexLimits(home = process.env.CODEX_HOME ?? join(homedir(), ".codex")): AdapterResult {
  const files = newestSession(join(home, "sessions"))
  // Walk back through recent sessions in case the newest one has not recorded limits yet.
  for (const file of files.slice(0, 5)) {
    const found = parseRateLimits(readTail(file.path))
    if (!found) continue
    return {
      unit: "percent",
      windows: found.windows,
      pctLeft: Math.min(...found.windows.map((window) => window.pctLeft)),
      account: readCodexIdentity(home).email,
      asOf: file.mtime,
      note: `Read from local Codex CLI logs${found.plan ? ` (${found.plan} plan)` : ""}. Updates when Codex is used.`,
    }
  }
  throw new Error("No Codex rate-limit data found. Run Codex once to record it.")
}

/**
 * ChatGPT plan limits. The local logs belong to the one ChatGPT account Codex CLI is signed in to on this machine, so
 * a connection is only matched when its account is that one (or when its account cannot be determined).
 */
export function makeCodexAdapter(home?: string): Adapter {
  return {
    id: "codex",
    integrations: ["openai"],
    accepts: (credential) => credential.type === "oauth" || credential.type === "external",
    async fetch({ credential, account }) {
      const codexHome = home ?? process.env.CODEX_HOME ?? join(homedir(), ".codex")
      const result = readCodexLimits(codexHome)
      const codex = readCodexIdentity(codexHome)

      const connectionEmail = account ?? (credential.type === "oauth" ? emailFromJwt(credential.access) : undefined)
      const connectionAccountId = credential.type === "oauth" ? chatgptAccountId(credential.access) : undefined
      const mismatch = (message: string) => {
        throw new Error(
          `${message} Plan limits are read from Codex CLI on this machine. Sign in to Codex with this account to track it.`,
        )
      }

      // The most exact identifier wins: the ChatGPT account ID, then the email.
      let confirmed = false
      if (connectionAccountId && codex.accountId) {
        if (connectionAccountId !== codex.accountId) {
          mismatch(`Codex is signed in as ${codex.email ?? "a different account"}, not this one.`)
        }
        confirmed = true
      } else if (connectionEmail && codex.email) {
        if (connectionEmail.toLowerCase() !== codex.email.toLowerCase()) {
          mismatch(`Codex is signed in as ${codex.email}, not ${connectionEmail}.`)
        }
        confirmed = true
      }

      return {
        ...result,
        // Never show Codex's email as this connection's account unless the two were matched.
        account: confirmed ? (connectionEmail ?? codex.email) : connectionEmail,
        note: confirmed
          ? result.note
          : `${result.note} Codex CLI is signed in as ${codex.email ?? "an unknown account"}. Could not confirm this connection is that account.`,
      }
    },
  }
}

export const codex: Adapter = makeCodexAdapter()

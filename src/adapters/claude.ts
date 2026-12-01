import { execFile } from "node:child_process"
import { tmpdir } from "node:os"
import { Unverified } from "../errors.ts"
import type { Adapter, AdapterResult, Window } from "../types.ts"

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"]

/** Offset of a time zone from UTC at a given instant, in milliseconds. */
function zoneOffsetMs(utcMs: number, timeZone: string): number {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone,
    hourCycle: "h23",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
  }).formatToParts(new Date(utcMs))
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value)
  const asUtc = Date.UTC(get("year"), get("month") - 1, get("day"), get("hour"), get("minute"), get("second"))
  return asUtc - Math.floor(utcMs / 1000) * 1000
}

/** "Dec 1, 6:20pm (Asia/Manila)" to epoch milliseconds. Returns undefined when the text is not in that shape. */
export function parseReset(text: string, now = Date.now()): number | undefined {
  const match = /^([A-Za-z]{3})[a-z]*\.?\s+(\d{1,2}),?\s+(\d{1,2})(?::(\d{2}))?\s*(am|pm)(?:\s*\(([^)]+)\))?\s*$/i.exec(
    text.trim(),
  )
  if (!match) return undefined
  const month = MONTHS.indexOf(match[1]!.toLowerCase())
  if (month < 0) return undefined
  const day = Number(match[2])
  const minute = Number(match[4] ?? 0)
  let hour = Number(match[3]) % 12
  if (match[5]!.toLowerCase() === "pm") hour += 12
  const timeZone = match[6]

  try {
    const at = (year: number): number => {
      if (!timeZone) return new Date(year, month, day, hour, minute).getTime()
      // Start from the wall clock read as UTC, then correct by the zone's offset. Two passes settle DST edges.
      const guess = Date.UTC(year, month, day, hour, minute)
      const first = guess - zoneOffsetMs(guess, timeZone)
      return guess - zoneOffsetMs(first, timeZone)
    }
    const year = new Date(now).getUTCFullYear()
    let result = at(year)
    // A reset is always in the future. A date that looks long past belongs to next year.
    if (result < now - 36 * 3_600_000) result = at(year + 1)
    return Number.isFinite(result) ? result : undefined
  } catch {
    return undefined
  }
}

function windowName(label: string): string {
  const text = label.trim().toLowerCase()
  if (text === "session") return "session"
  if (text === "week (all models)" || text === "week") return "weekly"
  return text.replace(/^week\s*/, "weekly ").replace(/[()]/g, "").trim()
}

/** Parse the output of `claude -p "/usage"`. Exported for tests. */
export function parseUsage(output: string, now = Date.now()): Window[] {
  const windows: Window[] = []
  // eslint-disable-next-line no-control-regex
  const text = output.replace(/\u001b\[[0-9;]*m/g, "")
  for (const line of text.split(/\r?\n/)) {
    const match = /^\s*Current\s+(.+?):\s*(\d+(?:\.\d+)?)%\s+used(?:\s*[·•-]\s*resets\s+(.+?))?\s*$/i.exec(line)
    if (!match) continue
    const used = Number(match[2])
    windows.push({
      name: windowName(match[1]!),
      pctLeft: Math.max(0, Math.min(100, 100 - used)),
      resetsAt: match[3] ? parseReset(match[3], now) : undefined,
    })
  }
  return windows
}

export type Runner = (args: string[], signal?: AbortSignal) => Promise<string>

function defaultRunner(command: string): Runner {
  // The Claude CLI is a .cmd/.ps1 shim on Windows, which needs a shell. The arguments are fixed strings, never user input.
  const shell = process.platform === "win32"
  return (args, signal) =>
    new Promise((resolve, reject) => {
      execFile(
        shell && /\s/.test(command) ? `"${command}"` : command,
        args,
        { cwd: tmpdir(), shell, windowsHide: true, maxBuffer: 1024 * 1024, signal, timeout: 40_000 },
        (error, stdout) => {
          if (error && !stdout) {
            const missing = (error as NodeJS.ErrnoException).code === "ENOENT" || /not recognized|not found/i.test(error.message)
            return reject(
              new Error(
                missing
                  ? "Claude Code CLI not found. Install it, or set the claudePath option to its full path."
                  : `Claude Code CLI failed: ${error.message.split("\n")[0]?.slice(0, 120)}`,
              ),
            )
          }
          resolve(stdout)
        },
      )
    })
}

export interface ClaudeOptions {
  /** Full path to the `claude` program. Defaults to `claude` on PATH. */
  command?: string
  /** Replaces the process runner. Used by tests. */
  run?: Runner
  now?: () => number
}

/**
 * Claude plan limits, read by running Claude Code's own `/usage` command. It prints the current session and weekly
 * percentages for the account Claude Code is signed in to on this machine, which is the login the Claude Agent
 * provider uses. The command is local, so it does not use the model.
 */
export function makeClaudeAdapter(options: ClaudeOptions = {}): Adapter {
  const run = options.run ?? defaultRunner(options.command || "claude")
  return {
    id: "claude",
    integrations: ["claude-agent"],
    timeoutMs: 45_000,
    async fetch({ account, connectionCount, signal }): Promise<AdapterResult> {
      // `--strict-mcp-config` stops Claude Code from starting your MCP servers just to print a number.
      const [usageOutput, authOutput] = await Promise.all([
        run(["-p", "/usage", "--strict-mcp-config"], signal),
        run(["auth", "status"], signal).catch(() => ""),
      ])

      let email: string | undefined
      let loggedIn = true
      try {
        const status = JSON.parse(authOutput) as { loggedIn?: boolean; email?: unknown }
        loggedIn = status.loggedIn !== false
        email = typeof status.email === "string" ? status.email : undefined
      } catch {
        /* older versions print no JSON. The usage output below still decides. */
      }
      if (!loggedIn) throw new Error("Claude Code is not signed in. Run `claude` and sign in, then refresh.")

      const windows = parseUsage(usageOutput, options.now?.())
      if (windows.length === 0) {
        throw new Error(
          "Claude Code's /usage did not report plan limits. That happens when it is signed in with an API key instead of a Claude plan.",
        )
      }

      // This reads one login for the whole machine. Never show it under a connection it may not belong to.
      if (account && email && account.toLowerCase() !== email.toLowerCase()) {
        throw new Unverified(
          `Claude Code on this machine is signed in as ${email}, not this account, so those limits don't apply here.`,
        )
      }
      if (!account && (connectionCount ?? 1) > 1) {
        throw new Unverified(
          `You have ${connectionCount} Claude connections and Claude Code is signed in as ${email ?? "one account"}. Can't tell which connection that is, so no limits are shown.`,
        )
      }

      return {
        unit: "percent",
        windows,
        pctLeft: Math.min(...windows.map((window) => window.pctLeft)),
        account: email,
        note: "Read from Claude Code's /usage on this machine.",
      }
    },
  }
}

export const claude: Adapter = makeClaudeAdapter()

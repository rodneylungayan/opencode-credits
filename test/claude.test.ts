import assert from "node:assert/strict"
import { test } from "node:test"
import { makeClaudeAdapter, parseReset, parseUsage, type Runner } from "../src/adapters/claude.ts"
import { Unverified } from "../src/errors.ts"

const NOW = Date.parse("2026-12-01T06:00:00Z")

const USAGE = `You are currently using your subscription to power your Claude Code usage

Current session: 46% used · resets Dec 1, 6:20pm (Asia/Manila)
Current week (all models): 27% used · resets Dec 4, 5pm (Asia/Manila)

What's contributing to your usage?
Approximate · sessions on this machine only · shares overlap

Last 24h · 388 requests · 6 sessions
  83%  Start fresh when you switch tasks · run /clear
`

test("parses session and weekly windows and converts used% to left%", () => {
  const windows = parseUsage(USAGE, NOW)
  assert.deepEqual(
    windows.map((window) => [window.name, window.pctLeft]),
    [
      ["session", 54],
      ["weekly", 73],
    ],
  )
})

test("does not mistake the 'what's contributing' tips for plan limits", () => {
  assert.equal(parseUsage("Last 24h · 388 requests\n  83%  Start fresh when you switch tasks", NOW).length, 0)
})

test("reset times are read in the zone Claude prints", () => {
  assert.equal(new Date(parseReset("Dec 1, 6:20pm (Asia/Manila)", NOW)!).toISOString(), "2026-12-01T10:20:00.000Z")
  assert.equal(new Date(parseReset("Dec 4, 5pm (Asia/Manila)", NOW)!).toISOString(), "2026-12-04T09:00:00.000Z")
  assert.equal(new Date(parseReset("Dec 1, 6:20pm (America/New_York)", NOW)!).toISOString(), "2026-12-01T23:20:00.000Z")
})

test("a reset that has rolled into the new year lands in the new year", () => {
  const now = Date.parse("2026-12-31T00:00:00Z")
  assert.equal(new Date(parseReset("Jan 2, 9am (Asia/Manila)", now)!).toISOString(), "2027-01-02T01:00:00.000Z")
})

test("unreadable reset text gives no time rather than a wrong one", () => {
  assert.equal(parseReset("sometime soon", NOW), undefined)
  assert.equal(parseReset("Dec 1, 6:20pm (Not/AZone)", NOW), undefined)
})

function runner(usage: string, auth: string | Error = JSON.stringify({ loggedIn: true, email: "me@company.com" })): { run: Runner; calls: string[][] } {
  const calls: string[][] = []
  const run: Runner = async (args) => {
    calls.push(args)
    if (args[0] === "auth") {
      if (auth instanceof Error) throw auth
      return auth
    }
    return usage
  }
  return { run, calls }
}

const input = (overrides: { account?: string; connectionCount?: number } = {}) => ({
  credential: { type: "external" as const, methodID: "claude" },
  integrationID: "claude-agent",
  fetch,
  ...overrides,
})

test("a single Claude connection gets the limits and the signed-in account", async () => {
  const { run, calls } = runner(USAGE)
  const result = await makeClaudeAdapter({ run, now: () => NOW }).fetch(input({ connectionCount: 1 }))
  assert.equal(result.pctLeft, 54)
  assert.equal(result.account, "me@company.com")
  assert.equal(result.windows!.length, 2)
  // It must run the local command without starting MCP servers, and never send a prompt.
  assert.ok(calls.some((args) => args.join(" ") === "-p /usage --strict-mcp-config"))
})

test("an account that matches the signed-in login is accepted, ignoring case", async () => {
  const { run } = runner(USAGE)
  const result = await makeClaudeAdapter({ run }).fetch(input({ account: "ME@Company.com", connectionCount: 2 }))
  assert.equal(result.pctLeft, 54)
})

test("a different account gets a warning and no numbers", async () => {
  const { run } = runner(USAGE)
  await assert.rejects(makeClaudeAdapter({ run }).fetch(input({ account: "other@home.com", connectionCount: 2 })), (error: Error) => {
    assert.ok(error instanceof Unverified)
    assert.match(error.message, /signed in as me@company\.com, not this account/)
    assert.doesNotMatch(error.message, /\d+\s*%/)
    return true
  })
})

test("with several Claude connections and no way to tell which is which, no numbers are shown", async () => {
  const { run } = runner(USAGE)
  await assert.rejects(makeClaudeAdapter({ run }).fetch(input({ connectionCount: 2 })), (error: Error) => {
    assert.ok(error instanceof Unverified)
    assert.match(error.message, /2 Claude connections/)
    assert.doesNotMatch(error.message, /\d+\s*%/)
    return true
  })
})

test("signed-out Claude Code gives a clear error", async () => {
  const { run } = runner(USAGE, JSON.stringify({ loggedIn: false }))
  await assert.rejects(makeClaudeAdapter({ run }).fetch(input({ connectionCount: 1 })), /not signed in/)
})

test("output without plan limits (API key login) gives a clear error", async () => {
  const { run } = runner("You are using an API key.\nNo usage limits.")
  await assert.rejects(makeClaudeAdapter({ run }).fetch(input({ connectionCount: 1 })), /did not report plan limits/)
})

test("a failing `auth status` does not hide the limits", async () => {
  const { run } = runner(USAGE, new Error("boom"))
  const result = await makeClaudeAdapter({ run }).fetch(input({ connectionCount: 1 }))
  assert.equal(result.pctLeft, 54)
  assert.equal(result.account, undefined)
})

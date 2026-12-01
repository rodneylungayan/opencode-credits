import assert from "node:assert/strict"
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { test } from "node:test"
import { Unverified } from "../src/errors.ts"
import { emailFromAuthFile, makeCodexAdapter, parseRateLimits, readCodexLimits } from "../src/adapters/codex.ts"

const event = (primary: number, secondary: number) =>
  JSON.stringify({
    type: "event_msg",
    payload: {
      type: "token_count",
      rate_limits: {
        primary: { used_percent: primary, window_minutes: 300, resets_at: 1_800_000_000 },
        secondary: { used_percent: secondary, window_minutes: 10080, resets_at: 1_800_100_000 },
        plan_type: "team",
      },
    },
  })

test("parses the newest rate_limits line and converts used% to left%", () => {
  const text = [event(10, 20), '{"type":"other"}', event(12, 87)].join("\n")
  const parsed = parseRateLimits(text)!
  assert.deepEqual(
    parsed.windows.map((window) => [window.name, window.pctLeft]),
    [
      ["5h", 88],
      ["weekly", 13],
    ],
  )
  assert.equal(parsed.windows[0]!.resetsAt, 1_800_000_000_000)
  assert.equal(parsed.plan, "team")
})

test("skips a half-cut first line from a tail read", () => {
  assert.ok(parseRateLimits(`{"cut":"rate_limits":{\n${event(1, 2)}`))
})

test("returns undefined when there is no rate limit data", () => {
  assert.equal(parseRateLimits('{"a":1}\n{"b":2}'), undefined)
})

test("reads from the newest session file and the account email", () => {
  const home = mkdtempSync(join(tmpdir(), "codex-"))
  const day = join(home, "sessions", "2026", "12", "01")
  mkdirSync(day, { recursive: true })
  writeFileSync(join(day, "rollout-a.jsonl"), `${event(5, 50)}\n`)
  const claims = Buffer.from(JSON.stringify({ email: "me@company.com" })).toString("base64url")
  writeFileSync(join(home, "auth.json"), JSON.stringify({ tokens: { id_token: `h.${claims}.s`, access_token: "SECRET" } }))

  const result = readCodexLimits(home)
  assert.equal(result.pctLeft, 50)
  assert.equal(result.account, "me@company.com")
  assert.ok(!JSON.stringify(result).includes("SECRET"))
  assert.equal(emailFromAuthFile(home), "me@company.com")
})

function codexHome(email: string): string {
  const home = mkdtempSync(join(tmpdir(), "codex-id-"))
  const day = join(home, "sessions", "2026", "12", "01")
  mkdirSync(day, { recursive: true })
  writeFileSync(join(day, "rollout-a.jsonl"), `${event(5, 50)}\n`)
  const claims = Buffer.from(JSON.stringify({ email })).toString("base64url")
  writeFileSync(join(home, "auth.json"), JSON.stringify({ tokens: { id_token: `h.${claims}.s` } }))
  return home
}

const oauth = (email?: string) => ({
  type: "oauth" as const,
  methodID: "x",
  refresh: "r",
  expires: 0,
  access: email ? `h.${Buffer.from(JSON.stringify({ email })).toString("base64url")}.s` : "opaque-token",
})

const run = (adapter: ReturnType<typeof makeCodexAdapter>, credential: ReturnType<typeof oauth>) =>
  adapter.fetch({ credential, integrationID: "openai", fetch })

test("limits are only attributed to the account Codex is signed in to", async () => {
  const adapter = makeCodexAdapter(codexHome("me@company.com"))

  const same = await run(adapter, oauth("ME@company.com"))
  assert.equal(same.pctLeft, 50)
  assert.equal(same.account, "ME@company.com")

  await assert.rejects(run(adapter, oauth("other@personal.com")), (error: Error) => {
    assert.ok(error instanceof Unverified)
    assert.match(error.message, /signed in as me@company\.com, not this account/)
    return true
  })
})

test("the ChatGPT account id is the most exact match and ignores emails", async () => {
  const home = mkdtempSync(join(tmpdir(), "codex-acct-"))
  const day = join(home, "sessions", "2026", "12", "01")
  mkdirSync(day, { recursive: true })
  writeFileSync(join(day, "rollout-a.jsonl"), `${event(5, 50)}\n`)
  writeFileSync(join(home, "auth.json"), JSON.stringify({ tokens: { account_id: "acct-1" } }))
  const adapter = makeCodexAdapter(home)
  const withAccount = (id: string) => ({
    ...oauth(),
    access: `h.${Buffer.from(JSON.stringify({ "https://api.openai.com/auth": { chatgpt_account_id: id } })).toString("base64url")}.s`,
  })

  const match = await run(adapter, withAccount("acct-1"))
  assert.doesNotMatch(match.note ?? "", /Could not confirm/)
  await assert.rejects(run(adapter, withAccount("acct-2")), /Sign in to Codex with this account/)
})

test("the email stored by OpenCode on the connection is used when the token has none", async () => {
  const adapter = makeCodexAdapter(codexHome("me@company.com"))
  const ok = await adapter.fetch({ credential: oauth(), account: "me@company.com", integrationID: "openai", fetch })
  assert.doesNotMatch(ok.note ?? "", /Could not confirm/)
  await assert.rejects(
    adapter.fetch({ credential: oauth(), account: "else@home.com", integrationID: "openai", fetch }),
    /not this account/,
  )
})

test("an unidentifiable connection gets a warning and no numbers, never another account's values", async () => {
  const adapter = makeCodexAdapter(codexHome("me@company.com"))
  await assert.rejects(run(adapter, oauth()), (error: Error) => {
    assert.ok(error instanceof Unverified)
    assert.match(error.message, /Can't tell which ChatGPT account/)
    assert.match(error.message, /signed in as me@company\.com/)
    // The warning must not carry any of the percentages.
    assert.doesNotMatch(error.message, /\d+\s*%/)
    return true
  })
})

test("throws a helpful error when Codex was never used", () => {
  const home = mkdtempSync(join(tmpdir(), "codex-empty-"))
  assert.throws(() => readCodexLimits(home), /No Codex rate-limit data/)
})

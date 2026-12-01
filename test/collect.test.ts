import assert from "node:assert/strict"
import { test } from "node:test"
import { adapters } from "../src/adapters/index.ts"
import { collect } from "../src/collect.ts"
import { Unverified } from "../src/errors.ts"
import type { Adapter, ConnectionLike, Credential, IntegrationLike } from "../src/types.ts"

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } })
}

const fakeFetch: typeof fetch = async (input) => {
  const url = String(input)
  if (url.endsWith("/api/v1/credits")) return jsonResponse({ data: { total_credits: 100, total_usage: 75 } })
  if (url.endsWith("/api/v1/key")) return jsonResponse({ data: { label: "work@company.com" } })
  if (url.endsWith("/user/balance"))
    return jsonResponse({ is_available: true, balance_infos: [{ currency: "USD", total_balance: "8.50" }] })
  if (url.endsWith("/users/me/balance")) return jsonResponse({}, 401)
  throw new Error(`unexpected url ${url}`)
}

const cred = (id: string, label: string): ConnectionLike => ({ type: "credential", id, label, method: "key" })

const integrations: IntegrationLike[] = [
  { id: "openrouter", name: "OpenRouter", connections: [cred("c1", "Company"), cred("c2", "Personal")] },
  { id: "deepseek", name: "DeepSeek", connections: [cred("c3", "me@home.com")] },
  { id: "moonshotai", name: "Moonshot", connections: [cred("c4", "bad key")] },
  { id: "anthropic", name: "Anthropic", connections: [cred("c5", "Claude")] },
  { id: "xai", name: "xAI", connections: [{ type: "env", name: "XAI_API_KEY" }] },
]

const resolve = async (_id: string, connection: ConnectionLike): Promise<Credential | undefined> =>
  connection.id === "c1" || connection.id === "c2" || connection.id === "c3" || connection.id === "c4"
    ? { type: "key", key: `sk-test-${connection.id}` }
    : { type: "key", key: "sk-other" }

test("collects every connection per provider, one row each", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  assert.equal(rows.length, 6)
  assert.deepEqual(
    rows.filter((row) => row.integrationID === "openrouter").map((row) => row.label),
    ["Company", "Personal"],
  )
})

test("uses the provider percentage and shows the provider's account name", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  const company = rows.find((row) => row.id === "openrouter:c1")!
  assert.equal(company.status, "ok")
  assert.equal(company.pctLeft, 25)
  assert.equal(company.pctBasis, "provider")
  assert.equal(company.account, "work@company.com")
  assert.equal(company.remaining, 25)
})

test("balance-only providers use a user budget, otherwise the highest balance seen", async () => {
  const withBudget = await collect({
    integrations,
    adapters,
    resolve,
    fetch: fakeFetch,
    peaks: {},
    budgets: { "deepseek:c3": 17 },
  })
  const budgeted = withBudget.rows.find((row) => row.id === "deepseek:c3")!
  assert.equal(budgeted.pctLeft, 50)
  assert.equal(budgeted.pctBasis, "budget")

  const first = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: { "deepseek:c3": 34 } })
  const peaked = first.rows.find((row) => row.id === "deepseek:c3")!
  assert.equal(peaked.pctLeft, 25)
  assert.equal(peaked.pctBasis, "peak")

  const fresh = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  assert.equal(fresh.peaks["deepseek:c3"], 8.5)
  assert.equal(fresh.rows.find((row) => row.id === "deepseek:c3")!.pctLeft, 100)
})

test("one failing account never hides the others", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  const bad = rows.find((row) => row.id === "moonshotai:c4")!
  assert.equal(bad.status, "error")
  assert.match(bad.message ?? "", /Rejected by provider/)
  assert.equal(rows.find((row) => row.id === "openrouter:c2")!.status, "ok")
})

test("providers without an adapter are listed as unsupported", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  const anthropic = rows.find((row) => row.integrationID === "anthropic")!
  assert.equal(anthropic.status, "unsupported")
  assert.equal(rows.find((row) => row.integrationID === "xai")!.label, "env XAI_API_KEY")
})

test("connections that need sign-in are reported, not fetched", async () => {
  let called = false
  const { rows } = await collect({
    integrations: [
      {
        id: "openrouter",
        name: "OpenRouter",
        connections: [{ type: "credential", id: "x", label: "Expired", method: "oauth", status: { status: "needs_auth", message: "Sign in again" } }],
      },
    ],
    adapters,
    resolve: async () => {
      called = true
      return undefined
    },
    fetch: fakeFetch,
    peaks: {},
  })
  assert.equal(rows[0]!.status, "needs_auth")
  assert.equal(called, false)
})

test("rows are tagged with whether they are the connection OpenCode uses now", async () => {
  const { rows } = await collect({
    integrations: [integrations[0]!],
    adapters,
    resolve,
    fetch: fakeFetch,
    peaks: {},
    active: { openrouter: "c2" },
  })
  assert.equal(rows.find((row) => row.id === "openrouter:c1")!.active, false)
  assert.equal(rows.find((row) => row.id === "openrouter:c2")!.active, true)
})

test("when the active connection is unknown the flag is left out, not guessed", async () => {
  const { rows } = await collect({ integrations: [integrations[0]!], adapters, resolve, fetch: fakeFetch, peaks: {} })
  assert.ok(rows.every((row) => !("active" in row)))
})

test("an adapter that cannot confirm the account yields a warning row with no numbers", async () => {
  const unsure: Adapter = {
    id: "unsure",
    integrations: ["openrouter"],
    async fetch() {
      throw new Unverified("Can't tell which account this is.")
    },
  }
  const { rows } = await collect({
    integrations: [integrations[0]!],
    adapters: [unsure],
    resolve,
    fetch: fakeFetch,
    peaks: {},
  })
  assert.equal(rows.length, 2)
  for (const row of rows) {
    assert.equal(row.status, "unverified")
    assert.match(row.message ?? "", /Can't tell which account/)
    assert.equal(row.pctLeft, undefined)
    assert.equal(row.remaining, undefined)
    assert.equal(row.windows, undefined)
  }
})

test("providers with no usage API say why, in plain words", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  assert.match(rows.find((row) => row.integrationID === "anthropic")!.message ?? "", /can't be read/)
  assert.notEqual(
    rows.find((row) => row.integrationID === "anthropic")!.message,
    rows.find((row) => row.integrationID === "xai")!.message,
  )
})

test("secrets never appear in row output, even when a provider echoes one back", async () => {
  const leaky: typeof fetch = async () => {
    // Built at runtime so secret scanners never see a key-shaped string in the source.
    throw new Error(`Bad token ${["sk", "or", "v1"].join("-")}-${"abcdefghijklmnopqrstuvwxyz0123456789"}`)
  }
  const { rows } = await collect({ integrations, adapters, resolve, fetch: leaky, peaks: {} })
  const serialized = JSON.stringify(rows)
  assert.ok(!serialized.includes("abcdefghijklmnop"))
  assert.ok(!serialized.includes("sk-test-c1"))
})

test("rows survive a strict JSON round trip (RPC output requirement)", async () => {
  const { rows } = await collect({ integrations, adapters, resolve, fetch: fakeFetch, peaks: {} })
  assert.deepEqual(JSON.parse(JSON.stringify(rows)).length, rows.length)
  assert.ok(!JSON.stringify(rows).includes("undefined"))
})

test("slow providers time out instead of hanging the page", async () => {
  const hang: typeof fetch = (_input, init) =>
    new Promise((_resolve, reject) => {
      init?.signal?.addEventListener("abort", () => reject(new Error("aborted")))
    })
  const { rows } = await collect({
    integrations: [integrations[0]!],
    adapters,
    resolve,
    fetch: hang,
    peaks: {},
    timeoutMs: 30,
  })
  assert.ok(rows.every((row) => row.status === "error" && /Timed out/.test(row.message ?? "")))
})

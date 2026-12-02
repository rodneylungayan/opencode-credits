import assert from "node:assert/strict"
import { test } from "node:test"
import { grok, GROK_BILLING_URL, parseGrokBilling } from "../src/adapters/grok.ts"
import { adapters, findAdapter } from "../src/adapters/index.ts"
import { collect } from "../src/collect.ts"
import type { AdapterInput, ConnectionLike, Credential } from "../src/types.ts"

const RESET = "2026-12-08T00:00:00.000Z"

test("converts SuperGrok usage percent to % left and a weekly window", () => {
  const result = parseGrokBilling({
    config: {
      creditUsagePercent: 40,
      currentPeriod: { start: "2026-12-01T00:00:00.000Z", end: RESET },
    },
  })
  assert.equal(result.pctLeft, 60)
  assert.equal(result.unit, "percent")
  assert.equal(result.windows![0]!.name, "weekly")
  assert.equal(result.windows![0]!.pctLeft, 60)
  assert.equal(result.resetsAt, Date.parse(RESET))
  assert.match(result.note ?? "", /SuperGrok/)
})

test("falls back to productUsage and remaining/total credits", () => {
  const result = parseGrokBilling({
    config: {
      billingPeriodEnd: RESET,
      productUsage: [{ product: "grok", usagePercent: 25, remainingCredits: 75, totalCredits: 100 }],
    },
  })
  assert.equal(result.pctLeft, 75)
  assert.equal(result.remaining, 75)
  assert.equal(result.total, 100)
  assert.equal(result.unit, "credits")
})

test("computes used% from remaining and total when no percent is sent", () => {
  const result = parseGrokBilling({ remainingCredits: 20, totalCredits: 80, billingPeriodEnd: RESET })
  assert.equal(result.pctLeft, 25)
  assert.equal(result.remaining, 20)
  assert.equal(result.total, 80)
})

test("clamps silly percentages", () => {
  assert.equal(parseGrokBilling({ creditUsagePercent: -5 }).pctLeft, 100)
  assert.equal(parseGrokBilling({ creditUsagePercent: 140 }).pctLeft, 0)
})

test("unix-second resets become milliseconds", () => {
  const result = parseGrokBilling({ creditUsagePercent: 10, billingPeriodEnd: 1_796_371_200 })
  assert.equal(result.resetsAt, 1_796_371_200_000)
})

test("a body with no usage figure is an error, not a fake 0%", () => {
  assert.throws(() => parseGrokBilling({ config: { currentPeriod: { end: RESET } } }), /Unexpected response/)
})

function input(fetchImpl: typeof fetch): AdapterInput {
  return {
    credential: { type: "oauth", access: "tok-test" },
    integrationID: "xai",
    fetch: fetchImpl,
  }
}

test("the adapter calls the Grok billing host with the OAuth token", async () => {
  const calls: string[] = []
  const fetchImpl: typeof fetch = async (url, init) => {
    calls.push(String(url))
    const headers = new Headers(init?.headers)
    assert.equal(headers.get("authorization"), "Bearer tok-test")
    assert.equal(headers.get("user-agent"), "opencode-credits")
    return new Response(JSON.stringify({ config: { creditUsagePercent: 70, billingPeriodEnd: RESET } }), {
      status: 200,
      headers: { "content-type": "application/json" },
    })
  }
  const result = await grok.fetch(input(fetchImpl))
  assert.equal(calls[0], GROK_BILLING_URL)
  assert.equal(result.pctLeft, 30)
})

test("only OAuth SuperGrok/Headless connections use this adapter", () => {
  assert.equal(findAdapter(adapters, "xai", { type: "oauth", access: "tok" })?.id, "grok")
  assert.equal(findAdapter(adapters, "xai", { type: "key", key: "xai-key" }), undefined)
})

test("collect shows weekly % left for SuperGrok OAuth and leaves API keys unsupported", async () => {
  const fetchImpl: typeof fetch = async (url) => {
    if (String(url).includes("cli-chat-proxy.grok.com")) {
      return new Response(JSON.stringify({ config: { creditUsagePercent: 40, billingPeriodEnd: RESET } }), {
        status: 200,
        headers: { "content-type": "application/json" },
      })
    }
    throw new Error(`unexpected url ${url}`)
  }
  const oauth: ConnectionLike = { type: "credential", id: "sub", label: "Company", method: "oauth" }
  const key: ConnectionLike = { type: "env", name: "XAI_API_KEY" }
  const resolve = async (_id: string, connection: ConnectionLike): Promise<Credential | undefined> =>
    connection.id === "sub" ? { type: "oauth", access: "tok-live" } : { type: "key", key: "xai-prepaid" }

  const { rows } = await collect({
    integrations: [{ id: "xai", name: "xAI", connections: [oauth, key] }],
    adapters,
    resolve,
    fetch: fetchImpl,
    peaks: {},
  })
  const sub = rows.find((row) => row.id === "xai:sub")!
  assert.equal(sub.status, "ok")
  assert.equal(sub.adapter, "grok")
  assert.equal(sub.pctLeft, 60)
  assert.equal(sub.pctBasis, "provider")
  assert.equal(sub.windows![0]!.name, "weekly")

  const prepaid = rows.find((row) => row.integrationID === "xai" && row.source === "env")!
  assert.equal(prepaid.status, "unsupported")
  assert.match(prepaid.message ?? "", /API key/)
})

import type { Adapter } from "../types.ts"
import { bearer, getJson, num, obj } from "./http.ts"

/** https://openrouter.ai/docs/api-reference/get-credits */
export const openrouter: Adapter = {
  id: "openrouter",
  integrations: ["openrouter"],
  async fetch(input) {
    const headers = { authorization: `Bearer ${bearer(input.credential)}` }
    const credits = obj(obj(await getJson(input, "https://openrouter.ai/api/v1/credits", headers)).data)
    const total = num(credits.total_credits)
    const used = num(credits.total_usage)
    if (total === undefined || used === undefined) throw new Error("Unexpected response from OpenRouter")

    // The key label identifies the account. It is optional, so a failure here must not hide the balance.
    let account: string | undefined
    try {
      const key = obj(obj(await getJson(input, "https://openrouter.ai/api/v1/key", headers)).data)
      if (typeof key.label === "string" && key.label) account = key.label
    } catch {
      account = undefined
    }

    const remaining = Math.max(0, total - used)
    return {
      unit: "USD",
      remaining,
      total,
      pctLeft: total > 0 ? (remaining / total) * 100 : undefined,
      account,
    }
  },
}

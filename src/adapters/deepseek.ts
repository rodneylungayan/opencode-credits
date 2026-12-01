import type { Adapter } from "../types.ts"
import { bearer, getJson, num, obj } from "./http.ts"

/** https://api-docs.deepseek.com/api/get-user-balance */
export const deepseek: Adapter = {
  id: "deepseek",
  integrations: ["deepseek"],
  async fetch(input) {
    const body = obj(await getJson(input, "https://api.deepseek.com/user/balance", { authorization: `Bearer ${bearer(input.credential)}` }))
    const infos = Array.isArray(body.balance_infos) ? body.balance_infos.map(obj) : []
    // Prefer USD, then whatever the account holds.
    const info = infos.find((item) => item.currency === "USD") ?? infos[0]
    if (!info) throw new Error("DeepSeek returned no balance information")
    const remaining = num(info.total_balance)
    if (remaining === undefined) throw new Error("Unexpected response from DeepSeek")
    return {
      unit: info.currency === "CNY" ? "CNY" : "USD",
      remaining,
      note: body.is_available === false ? "Balance is too low for API calls" : undefined,
    }
  },
}

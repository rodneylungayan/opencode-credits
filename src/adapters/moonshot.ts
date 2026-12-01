import type { Adapter } from "../types.ts"
import { bearer, getJson, num, obj } from "./http.ts"

/** https://platform.moonshot.ai/docs/api/balance */
export const moonshot: Adapter = {
  id: "moonshot",
  integrations: ["moonshotai", "moonshot", "kimi"],
  async fetch(input) {
    const data = obj(obj(await getJson(input, "https://api.moonshot.ai/v1/users/me/balance", { authorization: `Bearer ${bearer(input.credential)}` })).data)
    const remaining = num(data.available_balance)
    if (remaining === undefined) throw new Error("Unexpected response from Moonshot")
    return { unit: "USD", remaining }
  },
}

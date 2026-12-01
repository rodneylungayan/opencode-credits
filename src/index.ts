import { Plugin } from "@opencode/plugin"
import { adaptersFor } from "./adapters/index.ts"
import { collect } from "./collect.ts"
import { Credits } from "./rpc.ts"
import type { BalancesOutput, ConnectionLike, Credential, IntegrationLike } from "./types.ts"

const CACHE_MS = 60_000

function numberRecord(value: unknown): Record<string, number> {
  const out: Record<string, number> = {}
  if (value && typeof value === "object") {
    for (const [key, entry] of Object.entries(value)) {
      if (typeof entry === "number" && Number.isFinite(entry)) out[key] = entry
    }
  }
  return out
}

export default Plugin.define({
  id: "opencode-credits",
  async setup(ctx) {
    const budgets = numberRecord((ctx.options as Record<string, unknown>).budgets)
    const adapters = adaptersFor(ctx.options as Record<string, unknown>)
    let cache: BalancesOutput | undefined
    let inflight: Promise<BalancesOutput> | undefined

    const load = async (): Promise<BalancesOutput> => {
      // Whatever providers the user has added or connected right now. Nothing is hardcoded.
      const listed = await ctx.integration.list()
      const all = (listed.data as unknown as IntegrationLike[]).filter((integration) => integration.connections.length > 0)

      // Integrations also include things like MCP server logins. Keep only AI providers.
      let integrations = all
      try {
        const providers = (await ctx.provider.list()).data as unknown as { id: string; integrationID?: string }[]
        const ids = new Set(providers.flatMap((provider) => [provider.id, provider.integrationID ?? provider.id]))
        if (ids.size > 0) integrations = all.filter((integration) => ids.has(integration.id))
      } catch {
        integrations = all
      }

      // Which connection OpenCode uses right now for each provider, so a session can show the account it is on.
      const active: Record<string, string> = {}
      await Promise.all(
        integrations.map(async (integration) => {
          try {
            const connection = (await ctx.integration.connection.active(integration.id)) as
              | { type: string; id?: string; name?: string }
              | undefined
            const key = connection?.id ?? connection?.name
            if (key) active[integration.id] = key
          } catch {
            /* unknown is fine. The pill then falls back to the only connection, or says it is unclear. */
          }
        }),
      )

      const stored = await ctx.storage.get("peaks")
      const result = await collect({
        integrations,
        adapters,
        budgets,
        active,
        peaks: numberRecord(stored),
        fetch: globalThis.fetch,
        resolve: async (_integrationID: string, connection: ConnectionLike) => {
          const value = await ctx.integration.connection.resolve(connection as never)
          return value as unknown as Credential | undefined
        },
      })
      await ctx.storage.set("peaks", result.peaks)
      // RPC output must be strict JSON, so drop `undefined` fields.
      return JSON.parse(JSON.stringify({ rows: result.rows, generatedAt: Date.now() })) as BalancesOutput
    }

    const balances = async (refresh: boolean): Promise<BalancesOutput> => {
      if (!refresh && cache && Date.now() - cache.generatedAt < CACHE_MS) return cache
      // Several clients can ask at once. Share one round of provider calls.
      inflight ??= load()
        .then((output) => {
          cache = output
          return output
        })
        .finally(() => {
          inflight = undefined
        })
      return inflight
    }

    const registration = await ctx.rpc.register(Credits, {
      balances: async (input) => {
        const refresh = (input as { refresh?: boolean }).refresh === true
        const output = await balances(refresh)
        if (refresh) await registration.events.emit("updated", {})
        return output as never
      },
    })

    return () => {
      void registration.dispose()
    }
  },
})

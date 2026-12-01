import { findAdapter } from "./adapters/index.ts"
import { Unverified } from "./errors.ts"
import { unsupportedReason } from "./reasons.ts"
import type {
  AccountRow,
  Adapter,
  AdapterResult,
  ConnectionLike,
  Credential,
  IntegrationLike,
} from "./types.ts"

export interface CollectOptions {
  integrations: readonly IntegrationLike[]
  adapters: readonly Adapter[]
  /** Resolve a connection to its secret. Provided by OpenCode; never logged or returned. */
  resolve: (integrationID: string, connection: ConnectionLike) => Promise<Credential | undefined>
  fetch: typeof fetch
  /** Highest balance ever seen per row, used for a percentage when the provider reports none. */
  peaks: Record<string, number>
  /** Optional user budget per row id or integration id, in the provider's unit. */
  budgets?: Record<string, number>
  /** The connection OpenCode uses now for each integration: integration id to connection id (or env var name). */
  active?: Record<string, string>
  timeoutMs?: number
}

export interface CollectResult {
  rows: AccountRow[]
  peaks: Record<string, number>
}

function emailFromMetadata(credential: Credential | undefined): string | undefined {
  const metadata = credential && "metadata" in credential ? credential.metadata : undefined
  if (!metadata) return undefined
  for (const key of ["email", "accountEmail", "account", "login", "username"]) {
    const value = metadata[key]
    if (typeof value === "string" && value) return value
  }
  return undefined
}

function describeError(error: unknown): string {
  const message = error instanceof Error ? error.message : String(error)
  // Never let a secret reach the screen or a log, even if a provider echoes it back.
  return message.replace(/(sk|key|Bearer)[-_ ]?[A-Za-z0-9_\-.]{16,}/g, "$1-***").slice(0, 200)
}

async function withTimeout<T>(ms: number, run: (signal: AbortSignal) => Promise<T>): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  try {
    return await run(controller.signal)
  } catch (error) {
    if (controller.signal.aborted) throw new Error(`Timed out after ${Math.round(ms / 1000)}s`)
    throw error
  } finally {
    clearTimeout(timer)
  }
}

export async function collect(options: CollectOptions): Promise<CollectResult> {
  const peaks = { ...options.peaks }
  const tasks: Promise<AccountRow>[] = []

  for (const integration of options.integrations) {
    for (const connection of integration.connections) {
      tasks.push(row(integration, connection))
    }
  }

  async function row(integration: IntegrationLike, connection: ConnectionLike): Promise<AccountRow> {
    const source = connection.type === "env" ? "env" : "credential"
    const label = connection.type === "env" ? `env ${connection.name ?? ""}`.trim() : (connection.label ?? "")
    const id = `${integration.id}:${connection.id ?? connection.name ?? label}`
    const activeKey = options.active?.[integration.id]
    const base: AccountRow = {
      id,
      integrationID: integration.id,
      provider: integration.name,
      label,
      source,
      status: "unsupported",
      ...(activeKey === undefined ? {} : { active: activeKey === (connection.id ?? connection.name) }),
    }

    if (connection.status?.status === "needs_auth") {
      return { ...base, status: "needs_auth", message: connection.status.message }
    }

    let credential: Credential | undefined
    try {
      credential = await options.resolve(integration.id, connection)
    } catch (error) {
      return { ...base, status: "error", message: describeError(error) }
    }
    if (!credential) return { ...base, status: "needs_auth", message: "No credential available" }

    const account = emailFromMetadata(credential)
    const adapter = findAdapter(options.adapters, integration.id, credential)
    if (!adapter) {
      return {
        ...base,
        account,
        message: unsupportedReason(integration.id),
      }
    }

    let result: AdapterResult
    try {
      result = await withTimeout(adapter.timeoutMs ?? options.timeoutMs ?? 10_000, (signal) =>
        adapter.fetch({
          credential,
          integrationID: integration.id,
          account,
          connectionCount: integration.connections.length,
          fetch: options.fetch,
          signal,
        }),
      )
    } catch (error) {
      // Data that may belong to another account is never shown. The row says why instead.
      if (error instanceof Unverified) {
        return { ...base, account, adapter: adapter.id, status: "unverified", message: describeError(error) }
      }
      return { ...base, account, adapter: adapter.id, status: "error", message: describeError(error) }
    }

    let pctLeft = result.pctLeft
    let pctBasis: AccountRow["pctBasis"] = pctLeft === undefined ? undefined : "provider"

    if (pctLeft === undefined && result.remaining !== undefined) {
      const budget = options.budgets?.[id] ?? options.budgets?.[integration.id]
      if (budget && budget > 0) {
        pctLeft = Math.min(100, (result.remaining / budget) * 100)
        pctBasis = "budget"
      } else {
        peaks[id] = Math.max(peaks[id] ?? 0, result.remaining)
        if (peaks[id]! > 0) {
          pctLeft = Math.min(100, (result.remaining / peaks[id]!) * 100)
          pctBasis = "peak"
        }
      }
    }

    return {
      ...base,
      status: "ok",
      adapter: adapter.id,
      account: result.account ?? account,
      unit: result.unit,
      remaining: result.remaining,
      total: result.total,
      pctLeft,
      pctBasis,
      windows: result.windows,
      resetsAt: result.resetsAt,
      asOf: result.asOf,
      note: result.note,
    }
  }

  return { rows: await Promise.all(tasks), peaks }
}

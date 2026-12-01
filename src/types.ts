/** Shapes shared by the server part, the adapters and the TUI page. Keep this file free of runtime imports. */

export type Credential =
  | { type: "key"; key: string; metadata?: Record<string, unknown> }
  | {
      type: "oauth"
      access: string
      refresh?: string
      expires?: number
      methodID?: string
      metadata?: Record<string, unknown>
    }
  | { type: "external"; methodID?: string; metadata?: Record<string, unknown> }

export type Unit = "USD" | "CNY" | "credits" | "percent"

export interface Window {
  /** Human name, e.g. "5h" or "weekly". */
  name: string
  pctLeft: number
  /** Milliseconds since the Unix epoch. */
  resetsAt?: number
}

export interface AdapterResult {
  remaining?: number
  total?: number
  unit: Unit
  /** Set when the provider itself reports a percentage (rate-limit windows). */
  pctLeft?: number
  windows?: Window[]
  resetsAt?: number
  /** Account identity reported by the provider, usually an email or key label. */
  account?: string
  /** When the underlying number was recorded, if it is not live. */
  asOf?: number
  note?: string
}

export interface AdapterInput {
  credential: Credential
  integrationID: string
  /** Account email OpenCode has on record for this connection, if any. */
  account?: string
  fetch: typeof fetch
  signal?: AbortSignal
}

export interface Adapter {
  /** Stable adapter id, shown in the README table. */
  id: string
  /** Integration (provider) IDs this adapter handles. */
  integrations: readonly string[]
  /** Optional extra check, e.g. only OAuth credentials. */
  accepts?: (credential: Credential) => boolean
  fetch(input: AdapterInput): Promise<AdapterResult>
}

export type RowStatus = "ok" | "unsupported" | "needs_auth" | "error"

export interface AccountRow {
  /** `${integrationID}:${connectionID|envName}` */
  id: string
  integrationID: string
  provider: string
  /** The label OpenCode stores for this connection (user chosen, often an email). */
  label: string
  /** Account identity found by the adapter or in credential metadata. */
  account?: string
  source: "credential" | "env"
  status: RowStatus
  message?: string
  unit?: Unit
  remaining?: number
  total?: number
  pctLeft?: number
  /** What the percentage is measured against. */
  pctBasis?: "provider" | "budget" | "peak"
  windows?: Window[]
  resetsAt?: number
  asOf?: number
  note?: string
  adapter?: string
}

export interface ConnectionLike {
  type: "credential" | "env"
  id?: string
  name?: string
  label?: string
  method?: string
  status?: { status: string; message: string }
}

export interface IntegrationLike {
  id: string
  name: string
  connections: readonly ConnectionLike[]
}

export interface BalancesOutput {
  rows: AccountRow[]
  generatedAt: number
}

import type { AdapterInput, Credential } from "../types.ts"

/** The secret to send as a bearer token, or throw if this credential type cannot be used. */
export function bearer(credential: Credential): string {
  if (credential.type === "key") return credential.key
  if (credential.type === "oauth") return credential.access
  throw new Error("This connection has no readable secret")
}

export async function getJson(
  input: AdapterInput,
  url: string,
  headers: Record<string, string> = {},
): Promise<unknown> {
  const response = await input.fetch(url, {
    method: "GET",
    headers: { accept: "application/json", ...headers },
    signal: input.signal,
  })
  if (response.status === 401 || response.status === 403) {
    throw new Error(`Rejected by provider (HTTP ${response.status}). The key may not allow balance checks.`)
  }
  if (!response.ok) throw new Error(`Provider returned HTTP ${response.status}`)
  return response.json()
}

export function num(value: unknown): number | undefined {
  const parsed = typeof value === "string" ? Number(value) : value
  return typeof parsed === "number" && Number.isFinite(parsed) ? parsed : undefined
}

export function obj(value: unknown): Record<string, unknown> {
  return value && typeof value === "object" ? (value as Record<string, unknown>) : {}
}

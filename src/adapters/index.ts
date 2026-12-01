import type { Adapter, Credential } from "../types.ts"
import { codex } from "./codex.ts"
import { deepseek } from "./deepseek.ts"
import { moonshot } from "./moonshot.ts"
import { openrouter } from "./openrouter.ts"

/**
 * To add a provider: create `src/adapters/<name>.ts` exporting an `Adapter`, then add it here.
 * See CONTRIBUTING.md.
 */
export const adapters: readonly Adapter[] = [openrouter, deepseek, moonshot, codex]

export function findAdapter(
  list: readonly Adapter[],
  integrationID: string,
  credential: Credential,
): Adapter | undefined {
  return list.find(
    (adapter) =>
      adapter.integrations.includes(integrationID) && (adapter.accepts ? adapter.accepts(credential) : true),
  )
}

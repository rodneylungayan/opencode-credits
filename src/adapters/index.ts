import type { Adapter, Credential } from "../types.ts"
import { claude, makeClaudeAdapter } from "./claude.ts"
import { codex } from "./codex.ts"
import { deepseek } from "./deepseek.ts"
import { grok } from "./grok.ts"
import { moonshot } from "./moonshot.ts"
import { openrouter } from "./openrouter.ts"

/**
 * To add a provider: create `src/adapters/<name>.ts` exporting an `Adapter`, then add it here.
 * See CONTRIBUTING.md.
 */
export const adapters: readonly Adapter[] = [openrouter, deepseek, moonshot, grok, codex, claude]

/** The adapters with the user's plugin options applied. */
export function adaptersFor(options: Record<string, unknown>): readonly Adapter[] {
  const claudePath = typeof options.claudePath === "string" && options.claudePath ? options.claudePath : undefined
  if (!claudePath) return adapters
  return adapters.map((adapter) => (adapter.id === "claude" ? makeClaudeAdapter({ command: claudePath }) : adapter))
}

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

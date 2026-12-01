/** Why a provider shows no "% left", in plain words. Used for rows whose provider offers no usage data. */
const REASONS: Record<string, string> = {
  anthropic: "Anthropic has no balance or limit API for API keys, so % left can't be read.",
  xai: "xAI's billing API only reports prepaid API credits, not a Grok subscription's allowance, so % left can't be read for a subscription.",
  opencode: "OpenCode plan limits appear in the OpenCode plan card when your workspace has any.",
  openai: "OpenAI has no balance API for API keys, so % left can't be read.",
  google: "Google doesn't offer a balance API for this sign-in, so % left can't be read.",
}

export function unsupportedReason(integrationID: string): string {
  return REASONS[integrationID] ?? "This provider doesn't offer a usage API, so % left can't be read."
}

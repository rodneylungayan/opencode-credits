/** Why a provider shows no "% left", in plain words. Used for rows whose provider offers no usage data. */
const REASONS: Record<string, string> = {
  anthropic: "Anthropic has no balance or limit API for API keys, so % left can't be read.",
  xai: "This xAI connection is an API key. SuperGrok weekly credits are only readable for an OAuth sign-in (SuperGrok or Headless).",
  opencode: "OpenCode plan limits appear in the OpenCode plan card when your workspace has any.",
  openai: "OpenAI has no balance API for API keys, so % left can't be read.",
  google: "Google doesn't offer a balance API for this sign-in, so % left can't be read.",
}

export function unsupportedReason(integrationID: string): string {
  return REASONS[integrationID] ?? "This provider doesn't offer a usage API, so % left can't be read."
}

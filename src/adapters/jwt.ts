function claimsOf(token: string | undefined): Record<string, unknown> | undefined {
  const payload = token?.split(".")[1]
  if (!payload) return undefined
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>
  } catch {
    return undefined
  }
}

/** The ChatGPT account a token belongs to. Used only for local comparison, never displayed or stored. */
export function chatgptAccountId(token: string | undefined): string | undefined {
  const auth = claimsOf(token)?.["https://api.openai.com/auth"]
  if (!auth || typeof auth !== "object") return undefined
  const id = (auth as Record<string, unknown>).chatgpt_account_id
  return typeof id === "string" && id ? id : undefined
}

/**
 * Read the account email out of a JWT without verifying it. Only the email claim is returned and the token itself is
 * never stored or logged. Used to tell which account a connection belongs to.
 */
export function emailFromJwt(token: string | undefined): string | undefined {
  const payload = token?.split(".")[1]
  if (!payload) return undefined
  try {
    const claims = JSON.parse(Buffer.from(payload, "base64url").toString("utf8")) as Record<string, unknown>
    const direct = claims.email
    if (typeof direct === "string" && direct.includes("@")) return direct
    const profile = claims["https://api.openai.com/profile"]
    if (profile && typeof profile === "object") {
      const email = (profile as Record<string, unknown>).email
      if (typeof email === "string" && email.includes("@")) return email
    }
  } catch {
    /* not a JWT */
  }
  return undefined
}

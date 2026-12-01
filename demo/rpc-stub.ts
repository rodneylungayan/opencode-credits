/** The demo runs in a plain browser, so the OpenCode RPC helper is replaced with a stand-in that returns its input. */
export const Rpc = { define: <T>(definition: T): T => definition }

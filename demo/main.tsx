import { render } from "solid-js/web"
import { CreditsPanel } from "../src/gui/Panel.tsx"
import { createCreditsStore } from "../src/gui/store.ts"
import { css } from "../src/gui/styles.ts"
import { sampleBalances, sampleStats } from "./sample.ts"

// A stand-in for OpenCode's client. The real panel and store run unchanged against it.
const client = {
  rpc: () => ({ balances: async () => sampleBalances() }),
  experimental: {
    session: {
      stats: async (input: { from: number; to: number }) => ({
        data: sampleStats(Math.max(1, Math.round((input.to - input.from) / 86_400_000))),
      }),
    },
    usage: { limits: async () => ({ data: null }) },
  },
}

const style = document.createElement("style")
style.textContent = css
document.head.append(style)

const store = createCreditsStore({ client, options: { warnAt: 30, badAt: 10 } })
render(() => <CreditsPanel store={store} />, document.getElementById("app")!)

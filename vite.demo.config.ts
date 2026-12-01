import { fileURLToPath } from "node:url"
import { defineConfig } from "vite"
import solid from "vite-plugin-solid"

// Previews the real panel in a plain browser with made-up data: `npm run demo`, then open /demo/.
export default defineConfig({
  plugins: [solid()],
  resolve: {
    alias: { "@opencode/plugin/rpc": fileURLToPath(new URL("./demo/rpc-stub.ts", import.meta.url)) },
  },
  server: { port: 5199, strictPort: true, host: "127.0.0.1" },
})

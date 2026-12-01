import { Rpc } from "@opencode/plugin/rpc"

const empty = { type: "object", additionalProperties: false } as const

/** Contract between the server part (fetches balances) and the TUI page. Numbers only, never credentials. */
export const Credits = Rpc.define({
  id: "opencode-credits",
  methods: {
    balances: {
      input: {
        type: "object",
        properties: { refresh: { type: "boolean" } },
        additionalProperties: false,
      },
      output: {
        type: "object",
        properties: {
          rows: { type: "array", items: { type: "object" } },
          generatedAt: { type: "number" },
        },
        required: ["rows", "generatedAt"],
        additionalProperties: false,
      },
    },
  },
  events: {
    updated: { schema: empty },
  },
})

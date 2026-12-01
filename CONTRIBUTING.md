# Contributing

## Add a provider adapter

An adapter turns one provider's balance API into a common shape. Everything else (listing accounts, secrets, timeouts, caching, percentages, the page) is handled for you.

1. Create `src/adapters/<name>.ts`:

   ```ts
   import type { Adapter } from "../types.ts"
   import { bearer, getJson, num, obj } from "./http.ts"

   export const acme: Adapter = {
     id: "acme",
     integrations: ["acme"], // OpenCode integration ids this handles
     async fetch(input) {
       const body = obj(await getJson(input, "https://api.acme.dev/balance", { authorization: `Bearer ${bearer(input.credential)}` }))
       const remaining = num(body.balance)
       if (remaining === undefined) throw new Error("Unexpected response from Acme")
       return { unit: "USD", remaining }
     },
   }
   ```

2. Register it in `src/adapters/index.ts`.
3. Add a test with a mocked `fetch` (see `test/collect.test.ts`).
4. Add a row to the table in `README.md`.

### Result fields

- `remaining` and `total` when the provider gives amounts. Add `pctLeft` only when the provider reports it or `total` is a true lifetime total. Otherwise leave it out and the plugin falls back to a budget, then the highest balance seen.
- `windows` for rate-limit style limits (for example 5-hour and weekly).
- `account` when the provider tells you who the key belongs to.

### Rules

- **Never log, return or store a credential.** Adapters receive it in `input.credential` and must only use it to authenticate the request.
- Throw an `Error` with a short, helpful message on failure. The collector shows it on that row only and keeps the others.
- Honour `input.signal` (pass it to `fetch`). Calls time out after 10 seconds.
- Use only read-only endpoints.
- If an endpoint needs a special key type (admin or management key), say so in the error message.
- Keep `src/types.ts`, `src/collect.ts` and adapters free of OpenCode imports so they stay testable with `node --test`.

## Checks

```sh
npm test
npm run typecheck
```

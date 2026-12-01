# opencode-credits

See how much is left on every provider you have connected to [OpenCode](https://opencode.ai), per account, on its own page. It also shows a usage dashboard built from OpenCode's own records.

- **Dynamic.** It reads whatever providers and accounts you have connected right now. Add a provider with `/connect` and it appears. Nothing is hardcoded.
- **Per account.** Several accounts on one provider, such as a company and a personal subscription, each get their own row with the account label and email.
- **% left first.** Rows are sorted lowest-first so the account that needs attention is at the top.
- **Private.** Credentials are read inside the OpenCode server only. The page receives numbers, never keys. Requests go straight from your machine to each provider.

> **Status: early.** Built for the OpenCode V2 plugin API. See [What is verified](#what-is-verified).

## Pages

| Tab | Shows |
| --- | --- |
| **1 Credits** | One row per connected account: bar, % left, amount, reset time. Plus your OpenCode plan limits when your workspace has them. |
| **2 Usage** | Sessions, prompts, steps, tokens and spend through OpenCode for the last 24h / 7d / 30d, grouped by provider and model. |

It comes in two forms from one package:

- **Desktop app:** a **Credits & usage** tab in a session's side panel. Open it from the side panel's **+** menu, the command palette ("Credits and usage") or by typing `/credits`. A pill in the titlebar is always visible. It shows the account closest to running out (for example "OpenAI 13% left") and opens the panel when clicked. OpenCode has no plugin slot in the left navigation list, so the titlebar is the closest always-visible spot.
- **Terminal:** a full page opened with `/credits` (alias `/usage`). Keys: `r` refresh, `tab` or `1`/`2` switch tabs, `d` change period, `esc` close. A short warning shows in the home footer when an account is low.

## Install

Before it is published, point OpenCode at the folder in `opencode.json` (global: `~/.config/opencode/opencode.json`):

```jsonc
{
  "plugins": [
    {
      "package": "/absolute/path/to/opencode-credits",
      "options": {
        "warnAt": 30,
        "badAt": 10,
        "budgets": { "anthropic": 50, "xai:abc123": 100 }
      }
    }
  ]
}
```

The desktop app reads plugins from your **global** `opencode.json` only, so put the entry there.

Config changes reload live. The one exception is the desktop panel on a folder you loaded before building: OpenCode can keep an old resolution of the package in memory. If the panel is missing, build once (`npm run build`) and restart the OpenCode app so it resolves the package again. Installed packages do not have this problem.

```sh
npm install
npm run build   # builds dist/gui-experimental.cjs for the desktop panel
npm run dev     # rebuilds on every change while developing
npm run deploy  # builds, then copies into ~/.config/opencode/plugins/opencode-credits
```

`deploy` is the quickest way to try local changes in the desktop app. The target folder can be changed with `OPENCODE_PLUGIN_DIR`. If you use `deploy`, do not also list the same plugin in `opencode.json`, or it loads twice.

## What each provider can show

Only some providers expose a balance. The rest are listed honestly instead of guessed.

| Provider | Source | Result |
| --- | --- | --- |
| OpenRouter | `GET /api/v1/credits` | Credits left, % left |
| DeepSeek | `GET /user/balance` | Balance left |
| Moonshot (Kimi) | `GET /v1/users/me/balance` | Balance left |
| ChatGPT plan (`openai` OAuth) | Local Codex CLI logs | 5-hour and weekly % left |
| Everything else | No public balance API | Spend recorded by OpenCode, plus % left if you set a budget |

### Where "% left" comes from

1. **Provider percentage**: the provider reports it (ChatGPT/Codex windows, OpenRouter credits).
2. **Budget**: you set `budgets` in the plugin options. % left is the budget minus what OpenCode recorded in the last 30 days.
3. **Highest balance seen**: for balance-only providers (DeepSeek, Moonshot). The plugin remembers the highest balance it has seen and measures against it. The row says so.

Budget keys are an integration id (`anthropic`) or one account (`anthropic:<connection id>`).

### Notes on specific plans

- **ChatGPT plan limits** are read from the Codex CLI logs on this machine, so they update when Codex is used. They belong to the one ChatGPT account Codex is signed in to. A connection is matched by its ChatGPT account id, then by email. If the plugin cannot confirm a connection is that account, the row says so rather than guessing.
- **Claude and other subscriptions** have no public API for "% left", and subscription usage is recorded as $0 by OpenCode, so those rows show steps and tokens on the Usage tab.

## For other clients: RPC

```
POST /api/rpc/opencode-credits/balances
{ "input": { "refresh": true } }
```

Returns `{ "output": { "rows": [...], "generatedAt": 0 } }`. Results are cached for 60 seconds.

## What is verified

- Unit tests (`npm test`) cover the collector, every adapter against mocked responses, the Codex log parser and account matching, usage maths and formatting.
- Loaded into a running OpenCode server and called over the real RPC route with real connected accounts. The Codex adapter, per-account matching, provider filtering and the JSON contract were checked this way.
- OpenRouter, DeepSeek and Moonshot adapters have only been checked against documented response shapes, not live keys. Please open an issue if one is wrong.
- The server confirms it detects the desktop panel (`gui` feature) and serves the built bundle without errors.
- **Not yet verified:** how the desktop panel and the terminal page actually look when rendered. Both pass type checks and share tested logic, but layout may need tuning. The desktop panel uses an experimental OpenCode API that can change between releases.

## Adding a provider

See [CONTRIBUTING.md](./CONTRIBUTING.md). An adapter is one small file.

## Development

```sh
npm install
npm test
npm run typecheck
npm run build
```

## License

MIT

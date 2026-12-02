<p align="center">
  <img src="docs/featured.png" alt="opencode-credits: credits left on every provider connected to OpenCode" width="720" />
</p>

# opencode-credits

[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/rodneylungayan)

See how much is left on every provider connected to [OpenCode](https://opencode.ai), **per account**, on its own page. It also includes a usage dashboard built from OpenCode's own records.

- **Dynamic.** It reads whatever providers and accounts you have connected right now. Connect a provider and it appears. Nothing is hardcoded.
- **Per account.** Several accounts on one provider, such as a company and a personal subscription, each get their own card with the account label and email.
- **Honest.** It shows a number only when it can tell the number belongs to that account. Otherwise it shows a warning and no numbers. See [Row statuses](#row-statuses).
- **Follows you.** In a session, a pill shows the provider of the model you are using. Outside a session, a bubble shows the account closest to running out.
- **Private.** Credentials are read inside the OpenCode server only. The page receives numbers, never keys. Requests go straight from your machine to each provider.

> **Status: early.** Built for the OpenCode V2 plugin API and tested on OpenCode 2.4.3. See [What is verified](#what-is-verified).

## Screenshots

> These screenshots use **made-up sample data**. No real account is shown. You can reproduce them with `npm run demo`.

**Credits.** Lowest first, so the account that needs attention is at the top.

![The Credits tab: one card per account with a bar, % left and reset time](docs/screenshots/credits.png)

**Usage.** What you have used through OpenCode over the last 24 hours, 7 days or 30 days, by provider and model.

![The Usage tab: spend and tokens by provider and model](docs/screenshots/usage.png)

## Prerequisites

| You need | Why |
| --- | --- |
| **OpenCode** (V2 plugin API, tested on 2.4.3), desktop app or terminal | It is a plugin for OpenCode. |
| **At least one provider connected** in OpenCode | The page lists the providers you have connected. |
| **Node.js 22.18 or newer** and npm | To build the desktop panel from source. |

Only some providers can report what is left. Each one needs its own setup to show real numbers:

| Provider | What it needs |
| --- | --- |
| **Claude plan** (`claude-agent`) | [Claude Code](https://docs.claude.com/en/docs/claude-code) installed and signed in. Check with `claude auth status`. |
| **ChatGPT plan** (`openai`, sign-in) | [Codex CLI](https://github.com/openai/codex) signed in on the same machine and used at least once, so it has recorded your limits. |
| **Grok / SuperGrok** (`xai`, OAuth) | xAI SuperGrok or Headless connected in OpenCode with `/connect`. API keys cannot show the weekly pool. |
| **OpenRouter, DeepSeek, Moonshot** | An API key connected in OpenCode that is allowed to read the balance. |
| **Anything else** | Nothing. It is listed with a clear "no usage limit data" status and what OpenCode recorded. |

## Install

The package is not on npm yet, so install it from a folder.

```sh
git clone https://github.com/rodneylungayan/opencode-credits.git
cd opencode-credits
npm install
npm run build        # builds dist/gui-experimental.cjs for the desktop panel
```

Add it to your **global** `opencode.json` (`~/.config/opencode/opencode.json`). The desktop app reads plugins from there only.

```jsonc
{
  "plugins": [
    {
      "package": "/absolute/path/to/opencode-credits",
      "options": {
        "warnAt": 30,
        "badAt": 10
      }
    }
  ]
}
```

Config changes reload live. **The one exception:** if OpenCode loaded the folder before it was built, it can keep an old copy of the package in memory. If the desktop panel is missing, fully restart the OpenCode app once.

You can also try `opencode plugin add github:rodneylungayan/opencode-credits`. The package builds itself on install, but I have not tested that route yet.

### Options

| Option | Default | What it does |
| --- | --- | --- |
| `warnAt` | `30` | Below this % left a bar turns yellow. |
| `badAt` | `10` | Below this % left a bar turns red. |
| `budgets` | none | A budget in dollars for providers that have no balance API, by integration id (`"anthropic": 50`) or one account (`"anthropic:<connection id>"`). |
| `claudePath` | `claude` | Full path to the Claude Code program, if it is not on your PATH. |

## Where it shows up

| Place | What it shows |
| --- | --- |
| **Settings page "Credits & usage"** | Both tabs. Opens from anywhere, with or without a session. |
| **Session side panel** | The same content as a tab, from the panel's **+** menu. |
| **Pill above the composer** (in a session) | The provider of the model you are using, for example "Claude Agent 49% left". It follows you when you switch models. Click to open the page. |
| **Bubble at the bottom left** (outside a session) | The account closest to running out. Click to open the page. |
| **Titlebar pill** | The account closest to running out, always visible. |
| **Terminal** | A full page with `/credits` (alias `/usage`). Keys: `r` refresh, `tab` or `1`/`2` switch tabs, `d` change period, `esc` close. |

A provider with no usage limit data shows as "no limit data" with no colour, never as a made-up percentage.

## How it works

```mermaid
flowchart LR
  subgraph server["OpenCode server (this plugin)"]
    I["Connected providers<br/>and accounts"] --> C["Collector"]
    C --> A{{"Adapters<br/>one per provider"}}
    A --> R[("Rows: % left,<br/>account, status")]
  end
  A -- "read-only requests" --> P["Provider APIs<br/>(OpenRouter, DeepSeek, Moonshot)"]
  A -- "runs or reads" --> L["Claude Code /usage<br/>Codex CLI logs"]
  R -- "RPC: balances" --> G["Desktop page,<br/>panel and pills"]
  R -- "RPC: balances" --> T["Terminal page"]
  S["OpenCode session stats"] --> G
  S --> T
```

1. **Find the accounts.** The server part asks OpenCode which providers and connections exist, and which connection is active for each. MCP server logins are ignored.
2. **Pick an adapter.** Each provider has a small adapter that knows how to read its limits. Adapters get the credential inside the server and never return it.
3. **Read, with a safety rule.** An adapter either returns real numbers, or says it cannot be sure the numbers belong to this account. A mismatch becomes a warning, never a guess.
4. **Cache and serve.** Results are cached for 60 seconds and served over a small RPC call (`balances`). One slow or failing account never hides the others.
5. **Show.** The desktop and terminal pages call that RPC, add your usage from OpenCode's own session stats, sort lowest first, and draw it.

### Where "% left" comes from

1. **The provider's own percentage.** ChatGPT, Claude and SuperGrok windows, OpenRouter credits.
2. **Your budget.** Set `budgets` in the options. % left is the budget minus what OpenCode recorded in the last 30 days.
3. **The highest balance seen.** For balance-only providers (DeepSeek, Moonshot). The plugin remembers the highest balance it has seen and measures against it. The card says so.

### What each provider can show

| Provider | Source | Result |
| --- | --- | --- |
| Claude plan (`claude-agent`) | Runs Claude Code's own `/usage` command | Session and weekly % left, with reset times |
| ChatGPT plan (`openai` sign-in) | Local Codex CLI logs | 5-hour and weekly % left |
| Grok / SuperGrok (`xai` OAuth) | SuperGrok weekly billing for the signed-in subscription | Weekly % left, with reset time |
| OpenRouter | `GET /api/v1/credits` | Credits left, % left |
| DeepSeek | `GET /user/balance` | Balance left |
| Moonshot (Kimi) | `GET /v1/users/me/balance` | Balance left |
| Everything else | No public API | "No usage limit data", the reason, and what OpenCode recorded |

### Row statuses

| Status | What you see |
| --- | --- |
| ok | Real numbers from the provider |
| unsupported | "No usage limit data", the reason, and OpenCode's recorded activity (plus % left if you set a budget) |
| unverified | A warning that the account can't be confirmed, and no numbers |
| needs sign-in / error | The reason it could not be read |

### Notes on specific plans

- **Claude plan limits** come from running `claude -p "/usage"`, Claude Code's built-in command. It is local, so it does not use the model or count as a prompt. It reads the one account Claude Code is signed in to on this machine, which is the login the Claude Agent provider uses. Anthropic has no official API for this, so if a future Claude Code changes the `/usage` text, the card shows an error instead of wrong values.
- **ChatGPT plan limits** are read from the Codex CLI logs on this machine, so they update when Codex is used. They belong to the one ChatGPT account Codex is signed in to. A connection is matched by the email OpenCode stores for it, or by its ChatGPT account id when the token carries one. **If it cannot be confirmed, the card shows a warning and no numbers**, so one account's limits are never shown under another account.
- **Several accounts, one provider.** OpenCode records activity per provider, not per account, so that activity line is labelled "all accounts on this provider".
- **Grok / SuperGrok.** Weekly % left is read from xAI's SuperGrok billing for an OAuth connection (SuperGrok Subscription or Headless). That endpoint is unofficial and may change; if it does, the card shows an error instead of wrong values. An xAI API key still shows "no usage limit data", because prepaid API credits are a different pool.

## For other clients: RPC

```
POST /api/rpc/opencode-credits/balances
{ "input": { "refresh": true } }
```

Returns `{ "output": { "rows": [...], "generatedAt": 0 } }`. Results are cached for 60 seconds.

## What is verified

- Unit tests (`npm test`) cover the collector, every adapter against mocked responses, the Codex, Claude and Grok parsers and account matching, the provider pill logic and usage maths.
- Loaded into a running OpenCode server and called over the real RPC route with real accounts. The Claude, Codex and Grok adapters, per-account matching, active-account detection, provider filtering and the JSON contract were checked this way.
- OpenRouter, DeepSeek and Moonshot adapters have only been checked against documented response shapes, not live keys. Please open an issue if one is wrong.
- The Credits and Usage views were rendered in a browser from the real components (see the screenshots, sample data).
- **Not yet verified:** the exact placement of the composer pill and the bottom-left bubble inside OpenCode's window. The desktop plugin API is experimental and can change between releases.

## Adding a provider

See [CONTRIBUTING.md](./CONTRIBUTING.md). An adapter is one small file.

## Development

```sh
npm install
npm test
npm run typecheck
npm run build
npm run demo     # previews the real panel with sample data at http://127.0.0.1:5199/demo/
npm run deploy   # builds, then copies into ~/.config/opencode/plugins/opencode-credits
```

`deploy` is the quickest way to try local changes in the desktop app. The target folder can be changed with `OPENCODE_PLUGIN_DIR`. If you use `deploy`, do not also list the same plugin in `opencode.json`, or it loads twice.

## Support

If this saved you from running out of credits at a bad moment, you can buy me a coffee.

[![Buy Me A Coffee](https://img.shields.io/badge/Buy%20Me%20a%20Coffee-ffdd00?style=for-the-badge&logo=buy-me-a-coffee&logoColor=black)](https://buymeacoffee.com/rodneylungayan)

More of my work is at [rodneylungayan.com](https://www.rodneylungayan.com/).

## Disclaimer

This is an independent plugin. It is not made by, affiliated with or endorsed by the OpenCode project. OpenCode and its logo belong to their owners and appear here only to say what the plugin is for.

## License

MIT

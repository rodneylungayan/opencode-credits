import {
  Command,
  ComposerPill,
  MenuItem,
  Panel,
  Plugin,
  SettingsPage,
  Slot,
  Style,
  TitlebarItem,
  type PanelTab,
} from "@opencode/plugin/gui"
import { Show } from "solid-js"
import { lowest, providerPill } from "./model.ts"
import { CreditsPanel } from "./gui/Panel.tsx"
import { createCreditsStore } from "./gui/store.ts"
import { css } from "./gui/styles.ts"

export default Plugin.define({
  i18n: {
    en: {
      title: "Credits & usage",
      description: "How much is left on each connected provider account, and what you have used through OpenCode.",
      "command.open": "Credits and usage",
      "menu.open": "Credits & usage",
    },
  },
  setup(ctx) {
    // One store per window, shared by the page, the side panel and both pills.
    const store = createCreditsStore({
      get client() {
        return ctx.client
      },
      options: ctx.options as Record<string, unknown>,
    })
    void store.refresh(false)
    const timer = setInterval(() => void store.refresh(false), 5 * 60_000)

    const key = `${ctx.id}:main`
    const tab: PanelTab = {
      id: "main",
      get title() {
        return ctx.t("title")
      },
      closable: "compact",
      fallback: false,
    }

    ctx.add(Style, css)

    // The plugin's own page. It opens from anywhere, with or without a session.
    ctx.add(SettingsPage, {
      id: ctx.id,
      icon: "status",
      get title() {
        return ctx.t("title")
      },
      get entries() {
        return [{ id: "credits", title: ctx.t("title"), keywords: "credits usage balance quota limit left percent" }]
      },
      render: () => (
        <ctx.ui.SettingsLayout title={ctx.t("title")} description={ctx.t("description")}>
          <CreditsPanel store={store} />
        </ctx.ui.SettingsLayout>
      ),
    })

    // The same content as a tab in a session's side region.
    ctx.add(Panel, {
      id: "main",
      region: "side",
      list: (input) => (input.open.includes("main") ? [tab] : []),
      render: () => <CreditsPanel store={store} />,
    })

    const openPage = () => ctx.layout.settings(ctx.id)
    const openPanel = () => {
      const session = ctx.sessions.current()
      if (session) ctx.layout.open(key, session)
      else openPage()
    }

    ctx.add(
      Command,
      (): Command => ({
        id: "open",
        title: ctx.t("command.open"),
        keywords: "credits usage balance quota limit left percent",
        slash: { name: "credits" },
        run: openPage,
      }),
    )

    ctx.add(
      MenuItem,
      (): MenuItem => {
        const session = ctx.sessions.current()
        return {
          menu: "session.panel",
          id: "open",
          title: ctx.t("menu.open"),
          icon: "status",
          opened: !!session && ctx.layout.state(key, session) !== "closed",
          run: openPanel,
        }
      },
    )

    // Always-visible shortcut in the titlebar. Clicking opens the page.
    ctx.add(TitlebarItem, (): TitlebarItem => {
      const low = lowest(store.rows(), store.warnAt, store.badAt)
      return {
        id: "open",
        label: low ? low.label : ctx.t("title"),
        title: `${ctx.t("title")}${low ? `: ${low.label}` : ""}`,
        icon: "status",
        busy: store.loading() && !low,
        run: openPage,
      }
    })

    // Inside a session: the floating pill above the composer follows the provider of the model in use.
    // Click opens the page. Colours with how low it is. Providers with no limit data say so, with no colour.
    ctx.add(ComposerPill, {
      id: "provider",
      show: (input): ReturnType<ComposerPill["show"]> => {
        const providerID = input.screen.composer.model()?.providerID
        const pill = providerPill(store.rows(), providerID, store.warnAt, store.badAt)
        if (!pill) return undefined
        return {
          label: pill.label,
          icon: "status",
          tone:
            pill.level === "bad" ? "danger" : pill.level === "warn" ? "warning" : pill.level === "good" ? "success" : undefined,
          title: `${ctx.t("title")}. Click to open.`,
          run: openPage,
        }
      },
    })

    // Outside a session (Home and similar): a bubble at the bottom left showing the account closest to running out.
    ctx.add(Slot, {
      at: "window.bottom",
      render: () => {
        const low = () => (ctx.sessions.current() ? undefined : lowest(store.rows(), store.warnAt, store.badAt))
        return (
          <Show when={low()}>
            <div class="oc-credits-bubble-row">
              <button
                class={`oc-credits-bubble oc-credits-${low()!.level}`}
                title={`${ctx.t("title")}. Click to open.`}
                onClick={openPage}
              >
                <span class="oc-credits-dot" />
                {low()!.label}
              </button>
            </div>
          </Show>
        )
      },
    })

    return () => {
      clearInterval(timer)
    }
  },
})

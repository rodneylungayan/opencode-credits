import { createMemo, createSignal, For, onCleanup, onMount, Show } from "solid-js"
import { formatAge, formatAmount, formatPct, formatReset, level } from "../format.ts"
import { PERIODS } from "../model.ts"
import type { AccountRow } from "../types.ts"
import { byProvider, describeActivity, formatTokens, totalTokens } from "../usage.ts"
import type { CreditsStore } from "./store.ts"

function Meter(props: { pct?: number; label?: string; detail?: string; store: CreditsStore }) {
  const tone = () => level(props.pct, props.store.warnAt, props.store.badAt)
  return (
    <div class="oc-credits-meter">
      <div class="oc-credits-track" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(props.pct ?? 0)}>
        <div class={`oc-credits-fill oc-credits-${tone()}`} style={{ width: `${Math.max(0, Math.min(100, props.pct ?? 0))}%` }} />
      </div>
      <div class={`oc-credits-${tone()}`}>{formatPct(props.pct)}</div>
      <Show when={props.label || props.detail}>
        <div class="oc-credits-meta oc-credits-muted oc-credits-small">{[props.label, props.detail].filter(Boolean).join("  ·  ")}</div>
      </Show>
    </div>
  )
}

function Account(props: { row: AccountRow; store: CreditsStore }) {
  const r = () => props.row
  const identity = () => (r().account && r().account !== r().label ? r().account : undefined)
  return (
    <div class="oc-credits-card">
      <div class="oc-credits-title">
        <strong>{r().provider}</strong>
        <span>{r().label}</span>
        <Show when={identity()}>
          <span class="oc-credits-muted">{identity()}</span>
        </Show>
      </div>

      <Show when={r().windows?.length}>
        <For each={r().windows}>
          {(window) => (
            <Meter store={props.store} pct={window.pctLeft} label={window.name} detail={window.resetsAt ? formatReset(window.resetsAt) : undefined} />
          )}
        </For>
      </Show>
      <Show when={!r().windows?.length && (r().status === "ok" || r().pctLeft !== undefined)}>
        <Meter
          store={props.store}
          pct={r().pctLeft}
          detail={
            r().remaining !== undefined && r().unit
              ? `${formatAmount(r().remaining!, r().unit!)}${r().total ? ` of ${formatAmount(r().total!, r().unit!)}` : ""}`
              : undefined
          }
        />
      </Show>

      <Show when={r().status === "error" || r().status === "needs_auth"}>
        <div class="oc-credits-err oc-credits-small">
          {r().status === "needs_auth" ? "Sign in needed: " : "Could not read: "}
          {r().message}
        </div>
      </Show>
      <Show when={r().status === "unverified"}>
        <div class="oc-credits-warn oc-credits-small">
          <strong>⚠ Account not confirmed.</strong> {r().message}
        </div>
      </Show>
      <Show when={r().status === "unsupported"}>
        <div class="oc-credits-muted oc-credits-small">
          <strong>No usage limit data.</strong> {r().message}
        </div>
      </Show>
      <Show when={r().note}>
        <div class="oc-credits-muted oc-credits-small">{r().note}</div>
      </Show>
      <Show when={r().activity}>
        <div class="oc-credits-muted oc-credits-small">{describeActivity(r().activity)}</div>
      </Show>
      <Show when={r().pctBasis === "peak"}>
        <div class="oc-credits-muted oc-credits-small">% is measured against the highest balance seen. Set budgets in opencode.json for an exact figure.</div>
      </Show>
      <Show when={r().asOf}>
        <div class="oc-credits-muted oc-credits-small">as of {formatAge(r().asOf)}</div>
      </Show>
    </div>
  )
}

export function CreditsPanel(props: { store: CreditsStore }) {
  const store = props.store
  const [tab, setTab] = createSignal<"credits" | "usage">("credits")
  const providers = createMemo(() => byProvider(store.stats()))

  onMount(() => {
    void store.refresh(false)
    const timer = setInterval(() => void store.refresh(false), 5 * 60_000)
    onCleanup(() => clearInterval(timer))
  })

  return (
    <div class="oc-credits">
      <div class="oc-credits-bar">
        <button class="oc-credits-tab" aria-pressed={tab() === "credits"} onClick={() => setTab("credits")}>
          Credits
        </button>
        <button class="oc-credits-tab" aria-pressed={tab() === "usage"} onClick={() => setTab("usage")}>
          Usage
        </button>
        <span class="oc-credits-grow" />
        <button class="oc-credits-btn" disabled={store.loading()} onClick={() => void store.refresh(true)}>
          {store.loading() ? "Loading…" : "Refresh"}
        </button>
      </div>

      <Show when={store.error()}>
        <div class="oc-credits-err">{store.error()}</div>
      </Show>

      <Show when={tab() === "credits"}>
        <Show when={store.balances()} fallback={<div class="oc-credits-muted">Loading your connected providers…</div>}>
          <Show when={store.rows().length === 0}>
            <div class="oc-credits-muted">No connected providers found. Connect one in Settings.</div>
          </Show>
          <For each={store.rows()}>{(row) => <Account row={row} store={store} />}</For>

          <Show when={store.limits()?.go}>
            <div class="oc-credits-card">
              <div class="oc-credits-title">
                <strong>OpenCode plan</strong>
                <Show when={store.limits()?.workspace?.name}>
                  <span class="oc-credits-muted">{store.limits()!.workspace!.name}</span>
                </Show>
              </div>
              <For each={["rolling", "weekly", "monthly"] as const}>
                {(name) => (
                  <Show when={store.limits()?.go?.[name]}>
                    <Meter
                      store={store}
                      pct={100 - store.limits()!.go![name]!.percent}
                      label={name}
                      detail={`${formatReset(store.limits()!.go![name]!.resetsAt)}${store.limits()!.go![name]!.limited ? "  ·  limit reached" : ""}`}
                    />
                  </Show>
                )}
              </For>
            </div>
          </Show>
          <div class="oc-credits-muted oc-credits-small">Updated {formatAge(store.balances()?.generatedAt)}</div>
        </Show>
      </Show>

      <Show when={tab() === "usage"}>
        <div class="oc-credits-bar">
          <For each={PERIODS}>
            {(period, index) => (
              <button class="oc-credits-tab" aria-pressed={store.period() === index()} onClick={() => store.setPeriod(index())}>
                {period.key}
              </button>
            )}
          </For>
          <span class="oc-credits-muted oc-credits-small">Spend through OpenCode</span>
        </div>
        <Show when={store.stats()} fallback={<div class="oc-credits-muted">Loading usage…</div>}>
          <div class="oc-credits-muted">
            {store.stats()!.sessions} sessions · {store.stats()!.prompts} prompts · {store.stats()!.steps} steps · ${store.stats()!.cost.toFixed(2)} ·{" "}
            {formatTokens(totalTokens(store.stats()!.tokens))} tokens
          </div>
          <For each={providers()}>
            {(provider) => (
              <div class="oc-credits-card">
                <div class="oc-credits-title">
                  <strong>{provider.providerID}</strong>
                  <span>${provider.cost.toFixed(2)}</span>
                  <span class="oc-credits-muted">
                    {formatTokens(provider.tokens)} tokens · {provider.steps} steps
                  </span>
                </div>
                <For each={provider.models.slice(0, 5)}>
                  {(model) => (
                    <div class="oc-credits-model oc-credits-muted oc-credits-small">
                      <span>{model.id}</span>
                      <span>
                        ${model.cost.toFixed(2)} · {formatTokens(model.tokens)}
                      </span>
                    </div>
                  )}
                </For>
              </div>
            )}
          </For>
          <Show when={providers().length === 0}>
            <div class="oc-credits-muted">No usage recorded in this period.</div>
          </Show>

          <Show when={store.limits()?.budgets?.length}>
            <div class="oc-credits-h">OpenCode budgets</div>
            <For each={store.limits()!.budgets}>
              {(budget) => (
                <div class="oc-credits-card">
                  <Meter
                    store={store}
                    pct={budget.limit > 0 ? ((budget.limit - budget.spent) / budget.limit) * 100 : undefined}
                    detail={`$${budget.spent.toFixed(2)} of $${budget.limit.toFixed(2)}  ·  ${formatReset(budget.resetsAt)}`}
                  />
                </div>
              )}
            </For>
          </Show>
        </Show>
      </Show>
    </div>
  )
}

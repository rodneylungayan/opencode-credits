/** Colours that carry meaning come from the shared palette. Everything else inherits the app's theme. */
export const css = `
.oc-credits { display: flex; flex-direction: column; gap: 14px; padding: 14px; font-size: 13px; line-height: 1.45; overflow: auto; height: 100%; box-sizing: border-box; }
.oc-credits * { box-sizing: border-box; }
.oc-credits-bar { display: flex; align-items: center; gap: 6px; flex-wrap: wrap; }
.oc-credits-tab, .oc-credits-btn { appearance: none; border: 1px solid color-mix(in srgb, currentColor 22%, transparent); background: transparent; color: inherit; border-radius: 6px; padding: 3px 10px; font: inherit; cursor: pointer; }
.oc-credits-tab[aria-pressed="true"] { background: color-mix(in srgb, currentColor 14%, transparent); font-weight: 600; }
.oc-credits-btn:disabled { opacity: .5; cursor: default; }
.oc-credits-grow { flex: 1; }
.oc-credits-muted { opacity: .62; }
.oc-credits-small { font-size: 12px; }
.oc-credits-card { border: 1px solid color-mix(in srgb, currentColor 16%, transparent); border-radius: 8px; padding: 10px 12px; display: flex; flex-direction: column; gap: 6px; }
.oc-credits-title { display: flex; flex-wrap: wrap; gap: 4px 8px; align-items: baseline; }
.oc-credits-title strong { font-weight: 600; }
.oc-credits-meter { display: grid; grid-template-columns: 1fr auto; gap: 2px 10px; align-items: center; }
.oc-credits-track { height: 8px; border-radius: 99px; background: color-mix(in srgb, currentColor 16%, transparent); overflow: hidden; }
.oc-credits-fill { height: 100%; border-radius: 99px; transition: width .3s; }
.oc-credits-good { color: #4ade80; } .oc-credits-warn { color: #facc15; } .oc-credits-bad { color: #f87171; }
.oc-credits-fill.oc-credits-good { background: #4ade80; } .oc-credits-fill.oc-credits-warn { background: #facc15; } .oc-credits-fill.oc-credits-bad { background: #f87171; } .oc-credits-fill.oc-credits-muted { background: currentColor; opacity: .4; }
.oc-credits-meta { grid-column: 1 / -1; }
.oc-credits-err { color: #f87171; }
.oc-credits-h { font-weight: 600; margin: 4px 0 -4px; }
.oc-credits-model { display: flex; justify-content: space-between; gap: 8px; padding-left: 10px; }
`

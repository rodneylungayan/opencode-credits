// Build, then copy the plugin into OpenCode's global plugins folder so the app picks up local changes.
// Usage: npm run deploy            (default folder)
//        OPENCODE_PLUGIN_DIR=/path npm run deploy
import { execSync } from "node:child_process"
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync } from "node:fs"
import { homedir } from "node:os"
import { dirname, join, resolve } from "node:path"
import { fileURLToPath } from "node:url"

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..")
const configHome = process.env.XDG_CONFIG_HOME ?? join(homedir(), ".config")
const target = process.env.OPENCODE_PLUGIN_DIR ?? join(configHome, "opencode", "plugins", "opencode-credits")

if (resolve(target) === root) {
  console.error("Refusing to deploy onto the source folder.")
  process.exit(1)
}

console.log("Building…")
execSync("npm run build", { cwd: root, stdio: "inherit" })

// Copy over the top first so the plugin is never missing files while OpenCode's watcher reloads it. Then delete only
// files that no longer exist in the source, so stale files from older versions cannot linger. Nothing outside `target`
// is touched.
const shipped = ["src", "dist", "package.json", "README.md", "LICENSE"]
mkdirSync(target, { recursive: true })
for (const entry of shipped) {
  const from = join(root, entry)
  if (existsSync(from)) cpSync(from, join(target, entry), { recursive: true })
}

function prune(from, to) {
  if (!existsSync(to)) return
  for (const name of readdirSync(to)) {
    const source = join(from, name)
    const copy = join(to, name)
    if (!existsSync(source)) rmSync(copy, { recursive: true, force: true })
    else if (statSync(copy).isDirectory()) prune(source, copy)
  }
}
for (const entry of ["src", "dist"]) prune(join(root, entry), join(target, entry))

console.log(`Deployed to ${target}`)
console.log("OpenCode reloads the plugin on its own. If the desktop panel looks stale, reload the window.")

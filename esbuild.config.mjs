import esbuild from "esbuild"
import { builtinModules } from "node:module"
import { existsSync, mkdirSync, copyFileSync } from "node:fs"
import path from "node:path"

const production = process.argv[2] === "production"

// The test vault sits next to this project folder
const testVault = path.resolve("../test-vault")
const vaultPluginDir = path.join(testVault, ".obsidian", "plugins", "section-categories")
const filesToCopy = ["main.js", "manifest.json", "styles.css"]

// After every successful build, copy the plugin into the test vault
const copyToTestVault = {
  name: "copy-to-test-vault",
  setup(build) {
    build.onEnd((result) => {
      if (result.errors.length > 0 || !existsSync(testVault)) return
      mkdirSync(vaultPluginDir, { recursive: true })
      for (const file of filesToCopy) {
        copyFileSync(file, path.join(vaultPluginDir, file))
      }
      console.log("Copied plugin into test vault")
    })
  },
}

const context = await esbuild.context({
  entryPoints: ["src/main.ts"],
  bundle: true,
  // Obsidian provides these at runtime, so they are not bundled
  external: [
    "obsidian",
    "electron",
    "@codemirror/autocomplete",
    "@codemirror/collab",
    "@codemirror/commands",
    "@codemirror/language",
    "@codemirror/lint",
    "@codemirror/search",
    "@codemirror/state",
    "@codemirror/view",
    "@lezer/common",
    "@lezer/highlight",
    "@lezer/lr",
    ...builtinModules,
  ],
  format: "cjs",
  target: "es2018",
  logLevel: "info",
  sourcemap: production ? false : "inline",
  treeShaking: true,
  minify: production,
  outfile: "main.js",
  plugins: [copyToTestVault],
})

if (production) {
  await context.rebuild()
  await context.dispose()
} else {
  await context.watch()
}

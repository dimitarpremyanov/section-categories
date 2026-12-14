import { fileURLToPath } from "node:url"
import { defineConfig } from "vitest/config"

export default defineConfig({
  resolve: {
    // The obsidian package only contains types, so tests use a small stand-in
    alias: { obsidian: fileURLToPath(new URL("./tests/support/obsidian.ts", import.meta.url)) },
  },
  test: {
    environment: "jsdom",
    include: ["tests/**/*.test.ts"],
    setupFiles: ["tests/support/setup.ts"],
  },
})

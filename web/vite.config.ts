import { defineConfig } from "vitest/config";

export default defineConfig({
  base: "/first-contact/",
  oxc: { jsx: { runtime: "automatic", importSource: "preact" } },
  build: { target: "es2022", chunkSizeWarningLimit: 800 },
  test: { include: ["tests/**/*.test.ts"] },
});

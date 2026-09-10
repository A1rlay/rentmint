import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

export default defineConfig({
  resolve: {
    alias: {
      "@": fileURLToPath(new URL("./", import.meta.url)),
    },
  },
  test: {
    environment: "node",
    // Unit tests live beside the source. `tests/` belongs to Playwright
    // (see playwright.config.ts `testDir`) — running those under Vitest
    // would try to execute browser specs in Node.
    include: ["lib/**/*.test.ts", "app/**/*.test.ts"],
    exclude: ["node_modules/**", "tests/**", ".next/**"],
  },
});

import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(import.meta.dirname, ".") } },
  // Existing tests cover accounts as they work with MARCO_ACCOUNTS=on; tests/accounts-off.test.ts switches it off.
  test: { environment: "node", include: ["tests/**/*.test.ts"], setupFiles: ["tests/setup-no-gemini.ts"], env: { MARCO_ACCOUNTS: "on" } },
});

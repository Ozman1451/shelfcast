import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  resolve: { alias: { "@": path.resolve(__dirname, "src") } },
  test: { include: ["tests/**/*.test.ts"], testTimeout: 120_000, env: { ENGINE_DATA_DIR: path.resolve(__dirname, ".test-engine-data"), TOKEN_ENCRYPTION_KEY: "a".repeat(64), AUTH_SECRET: "test" } },
});

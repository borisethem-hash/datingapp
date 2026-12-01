import { defineConfig } from "vitest/config";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "src"),
      "server-only": path.resolve(__dirname, "tests/support/empty.ts"),
    },
  },
  test: {
    include: ["tests/unit/**/*.test.ts", "tests/integration/**/*.test.ts"],
    environment: "node",
    testTimeout: 60_000,
    hookTimeout: 120_000,
    pool: "forks",
    // Each integration file boots its own embedded Postgres (WASM); run files one at a time.
    fileParallelism: false,
    // Compile the WASM database with the baseline compiler only: the optimising tier needs several
    // hundred MB of commit and aborts the worker ("Fatal process out of memory: Zone") on small machines.
    execArgv: ["--no-wasm-tier-up", "--no-wasm-dynamic-tiering", "--wasm-num-compilation-tasks=1"],
    env: {
      DEMO_MODE: "true",
      DEMO_DB_PATH: "memory",
      TZ: "UTC",
    },
  },
});

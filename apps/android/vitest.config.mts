import { defineConfig } from "vitest/config";

// Only the plain TypeScript logic is tested here; screens need a phone.
export default defineConfig({ test: { include: ["test/**/*.test.ts"], environment: "node" } });

// vitest.config.ts
import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    reporters: ["default"],
    environment: "happy-dom",
    environmentOptions: {
      happyDOM: { url: "https://localhost:8443" },
    },
    env: { VITE_API_URL: "/api" },
    globals: true,
  },
});

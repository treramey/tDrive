import { defineConfig } from "oxfmt";
import ultracite from "ultracite/oxfmt";

export default defineConfig({
  ...ultracite,
  ignorePatterns: [
    ...(ultracite.ignorePatterns ?? []),
    ".agent/**",
    ".agents/**",
    ".claude/**",
    ".cursor/**",
    ".pi/**",
    "**/.svelte-kit/**",
    "**/.svelte-check/**",
    "**/.wrangler/**",
    "**/.alchemy/**",
    "**/dist/**",
    "**/build/**",
    "**/coverage/**",
    "**/_headers",
    "apps/web/worker-configuration.d.ts",
    "tools/oxlint/anti-slop/**",
    "packages/capability/vectors/**",
    "spec/telemetry.json",
  ],
});

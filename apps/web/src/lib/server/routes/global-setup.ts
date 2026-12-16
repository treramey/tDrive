import { execSync } from "node:child_process";
import { rmSync } from "node:fs";
import { join } from "node:path";

// Reset isolated test state and apply D1 migrations so every run starts
// from a known-empty database without touching the normal local dev state.
export default async function globalSetup() {
  const webRoot = join(import.meta.dirname, "..", "..", "..", "..");

  rmSync(join(webRoot, ".wrangler", "test-state"), {
    recursive: true,
    force: true,
  });
  execSync(
    "pnpm exec wrangler d1 migrations apply DB --local --persist-to .wrangler/test-state",
    {
      cwd: webRoot,
      stdio: "inherit",
    }
  );
}

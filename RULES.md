# tdrive Rat Stack Repository Rules

Operational rules for agents working in this repository. Follows [Rat Stack Specification v0.1](SPEC.md) and [VISION.md](VISION.md).

## Toolchain Floor

- **Package manager:** `pnpm` with exact pinned versions (no `^` or `~`; do not use Bun or npm for installs).
- **Task runner:** Turborepo (`pnpm turbo run check test build --summarize`).
- **Runtime stack:** Effect `4.2.0`, `@effect/platform-node` `4.2.0`, `@effect/sql-d1` `4.2.0`, `@effect/vitest` `4.2.0`, XState `6.0.0-beta.12`, `@xstate/effect` `1.0.0-beta.5`, Alchemy `2.0.0-beta.87`, `@alchemy.run/cloudflare` `2.0.0-beta.87`, `varlock` `1.25.0`.
- **Type checking:** `pnpm typecheck` (`effect-tsrs diagnostics --project tsconfig.json --strict --type-check`), `pnpm typecheck:tsc` (patched `tsc` via `@effect/tsgo`), `pnpm typecheck:fast` (`tsrs`).
- **Linting & formatting:** `pnpm run lint` (`ultracite check && oxfmt --check .`).
- **Environment schema:** Declare all environment variables in `.env.schema` and validate with `pnpm env:check`.
- **Conformance telemetry:** `pnpm spec:telemetry` validates `SPEC.md` links, law coverage, and evidence labels, generating `spec/telemetry.json`.

## Architecture Rules

- Keep `packages/core` free of vendor/provider adapters (`tdrive-boundaries/no-core-adapters`).
- Define new actions once with `defineContract` in `packages/core/src/contracts.ts`, implement them in `packages/core/src/capabilities.ts`, and project through `@tdrive/capability` (`no-hand-rolled-surface`).
- Import removable cartridges (`@tdrive/semantic`, `@tdrive/thumbnails`, `@tdrive/sites`, `@tdrive/feedback`) ONLY through `apps/web/src/lib/server/cartridges/<name>.ts` or `apps/infra/` (`tdrive-boundaries/no-cross-layer-imports`).
- Never bypass Git hooks (`--no-verify`, `-n`, `LEFTHOOK=0`, `core.hooksPath`, `.git/hooks` edits).
- Every `oxlint-disable*` or `@effect-diagnostics*` directive must include `-- <reason>` (`no-comments/directive-reason`).

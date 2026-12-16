# tdrive Vision

tdrive is a personal Cloudflare file drive and static site publisher built on the [Rat Stack](https://ratstack.sh/) architecture: **an application and its cloud declared as one typed program**.

## Core Commitments

1. **One typed program.** Shared Effect Schema contracts in [`packages/core/src/contracts.ts`](packages/core/src/contracts.ts) project through [`packages/capability`](packages/capability/src/index.ts) onto HTTP (`/api/capabilities/*`, `/openapi.json`), stateless MCP (`/mcp`), RPC (`/rpc`), CLI (`@tdrive/cli`), and read-only Code Mode (`/api/execute`).
2. **Infrastructure as Effects.** [`apps/infra/alchemy.run.ts`](apps/infra/alchemy.run.ts) declares Cloudflare D1, R2, KV, Vectorize, SvelteKit, and StaticSite resources in TypeScript with stage-gated `retain(stage === "prod")` policies.
3. **Removable cartridges.** Optional capabilities (`@tdrive/semantic`, `@tdrive/thumbnails`, `@tdrive/sites`, `@tdrive/feedback`) live behind single import seams in `apps/web/src/lib/server/cartridges/` with explicit core fallbacks (`*-off.ts`), state disposition docs, and automated two-part removal tests.
4. **The fence makes shortcuts loud.** Strict TypeScript 7, `@yielded/effect-tsrs --strict --type-check`, type-aware Oxlint (`ultracite`, `anti-slop`, `anti-slop-effect`, `tdrive-boundaries`, `tdrive-patterns`, `no-comments`, `effect-tests`, `@xstate/effect/oxlint`), `oxfmt`, `varlock`, staged-tree Lefthook pre-commit hooks, and VCS hook-bypass guards enforce invariants before code merges.
5. **Honest evidence over theater.** [`SPEC.md`](SPEC.md) records the evidence tier for every Rat Stack law (L1–L7), verifies portable authority and verdict vectors, plants canary bugs to prove guards still fire, and marks unchecked production claims explicitly as `not-checked`.

## Decision Boundaries

- **Safe by default:** Changes that keep `pnpm turbo run check test build`, `pnpm env:check`, `pnpm spec:telemetry`, and all L1–L7 fence tests green while keeping core free of vendor adapters.
- **Needs owner sign-off:** Weakening hooks or lint rules, replacing pnpm/Turborepo/Effect/XState/Alchemy, or destroying retained production D1/R2/KV/Vectorize resources.

# tdrive Rat Stack Specification Conformance (v0.1)

This document records how `tdrive` conforms to the [Rat Stack Specification v0.1](https://ratstack.sh/systems/specification). **Principles govern evolution. Laws govern conformance.**

## 1. Evidence Taxonomy

Every claim in Section 2 uses one of the canonical Rat Stack evidence labels:

- `proved` — mechanically verified deduction under stated assumptions.
- `bounded-checked` — model checker explored a bounded state space.
- `property-tested` — automated tests verify generated or exhaustive inputs against an independent expectation.
- `lint-fenced` — static Oxlint or compiler rule rejects the prohibited source pattern.
- `review-only` — claim rests on documented manual inspection or runbook.
- `not-checked` — no completed automated check exists for this claim under live conditions.
- `inapplicable` — the law's trigger condition is absent.

## 2. Conformance Ledger (Laws L1–L7)

### L1. Authority and capability enforcement

- **L1, `property-tested` for portable authority boundary vectors.** [conformance.test.ts](packages/capability/test/conformance.test.ts) verifies both [evaluateAuthorityPure](packages/capability/src/conformance.ts) and [evaluateAuthority](packages/capability/src/authority-matrix.ts) against all 858 published cases in [authority-boundary.v1.json](packages/capability/vectors/authority-boundary.v1.json) and proves a planted stale-grant bug fails.
- **L1, `property-tested` for pre-approval and post-approval enforcement.** [authorization.test.ts](packages/capability/test/authorization.test.ts) verifies [implement](packages/capability/src/implement.ts) blocks execution on initial refusal before approval and re-checks authorization after approval if revoked during the wait, leaving handler execution count at zero.
- **L1, `property-tested` for invoke vs policy-admin separation.** [authority.test.ts](packages/core/test/authority.test.ts) verifies [evaluateTdriveAuthority](packages/core/src/authority.ts) blocks invoke-only API keys (`read-only` and `read-write`) from `createApiKey`, `revokeApiKey`, and `revokeSessions` on every surface with zero executions.
- **L1, `not-checked` for deployed production lock atomicity.** Atomic enforcement between authorization check and remote D1 write commit in live Cloudflare production remains `not-checked`.

### L2. Projection equivalence and explicit reachability

- **L2, `property-tested` for single-contract multi-surface projection.** [contracts.ts](packages/core/src/contracts.ts) defines actions once and projects them via [toHttpApi](packages/capability/src/to-http-api.ts), [toMcpHandler](packages/capability/src/to-toolkit.ts), [toRpc](packages/capability/src/to-rpc.ts), [toCommand](packages/capability/src/to-command.ts), and [toCodeMode](packages/capability/src/to-code-mode.ts). [ratstack-surfaces.test.ts](apps/web/src/lib/server/routes/ratstack-surfaces.test.ts) and [authorization.test.ts](packages/capability/test/authorization.test.ts) verify equivalent outcomes across HTTP, MCP, RPC, and Code Mode and refusal of excluded surfaces (write tools blocked on `code-mode`; policy-admin tools blocked on `mcp`, `rpc`, `cli`, and `code-mode`).
- **L2, `lint-fenced` against hand-rolled MCP surfaces and browser/server leaks.** [oxlint-plugin-boundaries.ts](scripts/oxlint-plugin-boundaries.ts) enforces `tdrive-boundaries/no-hand-rolled-surface` and `tdrive-boundaries/no-browser-server-imports`, verified by [fence-rules.test.ts](packages/core/test/fence-rules.test.ts).
- **L2, `not-checked` for exhaustive live cross-surface parity.** Full live-deployment equivalence across every legacy REST endpoint and every caller combination remains `not-checked`.

### L3. Unknown stays distinct

- **L3, `property-tested` for portable verdict lattice vectors.** [conformance.test.ts](packages/capability/test/conformance.test.ts) verifies [verdict.ts](packages/capability/src/verdict.ts) and [evaluateVerdictVector](packages/capability/src/conformance.ts) against all 112 published cases in [verdict-lattice.v1.json](packages/capability/vectors/verdict-lattice.v1.json) and proves forged, copied, and cross-decoder readings evaluate to `unknown`.
- **L3, `property-tested` for unavailable guard, semantic outage, and indexing retries.** [auth-guard.test.ts](packages/auth/test/auth-guard.test.ts) verifies KV outages return `unknown` rather than `pass` or `fail`; [semantic.test.ts](packages/semantic/test/semantic.test.ts) verifies Vectorize outages return `unknown` distinct from zero matches; [replay-and-machines.test.ts](packages/core/test/replay-and-machines.test.ts) verifies [indexingMachine](packages/core/src/machines/indexing.ts) keeps `PROVIDER_UNKNOWN` retryable until max attempts; [authority.test.ts](packages/core/test/authority.test.ts) verifies unknown/stale guard states fail closed with `deny:unknown-fail-closed`.
- **L3, `lint-fenced` for typed errors and boundary parsing.** [oxlint.config.ts](oxlint.config.ts) enforces `tdrive-patterns/effect-try-needs-catch`, `anti-slop/*`, `anti-slop-effect/*`, and strict Effect diagnostics in [tsconfig.base.json](tsconfig.base.json).
- **L3, `not-checked` for production telemetry latency gaps.** Observing late or missing Cloudflare telemetry spans in production remains `not-checked`.

### L4. Single durable owner and replay safety

- **L4, `property-tested` for idempotent replay and terminal dead letters.** [replay-and-machines.test.ts](packages/core/test/replay-and-machines.test.ts) verifies [evaluateReplay](packages/core/src/replay-ledger.ts) applies once per key, replays the saved receipt on retry after lost acknowledgement, and keeps dead letters terminal. [feedback.test.ts](packages/feedback/test/feedback.test.ts) verifies duplicate `send_feedback` reports merge by digest without duplicating entries.
- **L4, `review-only` for D1 authoritative ownership.** D1 (`@tdrive/database`) is the single durable owner for file metadata, versions, tags, site sessions, and indexing leases; FTS, Vectorize embeddings, and R2 thumbnails are derived copies rebuildable from committed D1 + R2 state.
- **L4, `not-checked` for live production multi-region replay.** Replay safety under real production Cloudflare network partitions remains `not-checked`.

### L5. Owed work stays findable

- **L5, `property-tested` for owed-work enumeration and finite lifecycles.** [owed-work.ts](packages/core/src/owed-work.ts) defines `OwedWorkPort` and [runtime.ts](apps/web/src/lib/server/capabilities/runtime.ts) enumerates pending/leased indexing jobs and expired site sessions directly from D1 without prior knowledge of missing IDs. [replay-and-machines.test.ts](packages/core/test/replay-and-machines.test.ts) verifies [indexingMachine](packages/core/src/machines/indexing.ts), [sitePublishMachine](packages/core/src/machines/site-publish.ts), and [deviceAuthMachine](packages/core/src/machines/device-auth.ts).
- **L5, `not-checked` for live Cloudflare cron alarm recovery.** Scheduled production cron execution under live Cloudflare outages remains `not-checked`.

### L6. Cartridge isolation and two-part removal

- **L6, `lint-fenced` for core isolation and cartridge seams.** [oxlint-plugin-boundaries.ts](scripts/oxlint-plugin-boundaries.ts) enforces `tdrive-boundaries/no-core-adapters` and `tdrive-boundaries/no-cross-layer-imports`, restricting `@tdrive/semantic`, `@tdrive/thumbnails`, `@tdrive/sites`, and `@tdrive/feedback` imports to their single seam files in `apps/web/src/lib/server/cartridges/` and `apps/infra/`.
- **L6, `property-tested` for two-part removal (preservation and absence).** [cartridge-removal.test.ts](packages/core/test/cartridge-removal.test.ts) removes each of `@tdrive/semantic`, `@tdrive/thumbnails`, `@tdrive/sites`, and `@tdrive/feedback`, substitutes its core `*-off` fallback, verifies clean isolated `tsc --noEmit` preservation, verifies planted removed imports fail with `TS2307`, verifies retired capabilities disappear from `selectCapabilities(...)`, and verifies zero provider effects.
- **L6, `review-only` for state disposition and Alchemy retention.** Each cartridge README ([database](packages/database/README.md), [blobs](packages/blobs/README.md), [auth](packages/auth/README.md), [semantic](packages/semantic/README.md), [thumbnails](packages/thumbnails/README.md), [sites](packages/sites/README.md), [feedback](packages/feedback/README.md)) distinguishes disabled, removed, and destroyed states. [alchemy.run.ts](apps/infra/alchemy.run.ts) gates retention with `retain(stage === "prod")`, enforced by `tdrive-patterns/retain-needs-stage-policy`.
- **L6, `not-checked` for live Cloudflare production removal and state migration.** Production resource removal and live data migration remain `not-checked`.

### L7. Honest verification

- **L7, `property-tested` for Effect fence canary.** [effect-fence-canary.test.ts](packages/core/test/effect-fence-canary.test.ts) plants `floatingEffect`, `tryCatchInEffectGen`, `runEffectInsideEffect`, and `effectFnOpportunity` bugs and proves real `effect-tsrs --strict --type-check` rejects every plant and accepts the clean control.
- **L7, `property-tested` for Oxlint boundary/pattern/comment rules and VCS hook-bypass policy.** [fence-rules.test.ts](packages/core/test/fence-rules.test.ts) proves real Oxlint catches every planted boundary, seam, hand-rolled surface, prose comment, reasonless directive, and bare `retain()` violation. [vcs-command-policy.test.ts](packages/core/test/vcs-command-policy.test.ts) proves [vcs-command-policy.js](scripts/vcs-command-policy.js) blocks all 12 hook-bypass forms while allowing valid commands.
- **L7, `property-tested` for ledger integrity and epistemic telemetry.** [spec-telemetry.ts](scripts/spec-telemetry.ts) and [spec-ledger.test.ts](packages/core/test/spec-ledger.test.ts) validate every link, law section, and evidence label in this document and emit `spec/telemetry.json`.
- **L7, `not-checked` for deployed production verification.** End-to-end verification of live Cloudflare deployments remains `not-checked` by local CI.

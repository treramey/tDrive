---
"@tdrive/cli": minor
"@tdrive/core": minor
---

Adopt Rat Stack conformance: Effect 4.2.0, pnpm + Turborepo workspace, single-contract capability projections across CLI/HTTP/MCP/RPC/Code Mode, removable cartridges, Alchemy infra declarations, and strict type/lint/hook fences.

Complete the pnpm migration across CI, release automation, and test fixtures, deploy the Alchemy production stack (`prod`) from CI via `workflow_call` with built-in `GITHUB_TOKEN`, and order `@tdrive/web#build` after `typecheck`.

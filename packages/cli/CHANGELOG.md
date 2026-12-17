# @tdrive/cli

## 0.2.0

### Minor Changes

- 056ca37: Download CLI releases and upgrades from treramey/tDrive. Keep release-pinned installers and SHA-256 verification.

  Start the new release stream at 0.2.0 so it sorts above the existing cli-v0.1.7 assets, whose versions were injected at build time.

- 33af3ca: Adopt Rat Stack conformance: Effect 4.2.0, pnpm + Turborepo workspace, single-contract capability projections across CLI/HTTP/MCP/RPC/Code Mode, removable cartridges, Alchemy infra declarations, and strict type/lint/hook fences.

  Complete the pnpm migration across CI, release automation, and test fixtures, deploy the Alchemy production stack (`prod`) from CI via `workflow_call` with built-in `GITHUB_TOKEN`, and order `@tdrive/web#build` after `typecheck`.

### Patch Changes

- Updated dependencies [33af3ca]
  - @tdrive/core@0.2.0
  - @tdrive/capability@0.2.0

# @tdrive/sites

Removable static site publishing cartridge for tdrive.

## Remove the cartridge

1. Switch `apps/web/src/lib/server/cartridges/sites.ts` to re-export `sitesOffLayer` from `@tdrive/core/sites-off`.
2. Delete `packages/sites` and remove `@tdrive/sites` from `apps/web/package.json`.
3. Run `pnpm install && pnpm turbo run check test build`.

## State disposition

- **Disabled**: `publishSite` returns `CartridgeDisabledError`; existing site files remain readable.
- **Removed**: `publishSite` disappears from HTTP, MCP, RPC, and CLI discovery and execution.
- **Destroyed**: Requires explicit deletion of site rows in D1 and `sites/*` prefixes in R2.

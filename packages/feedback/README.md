# @tdrive/feedback

Removable private agent feedback (`send_feedback`) cartridge for tdrive. Identical reports merge by digest (L4 replay safety).

## Remove the cartridge

1. Switch `apps/web/src/lib/server/cartridges/feedback.ts` to re-export from `@tdrive/core/feedback-off`.
2. Delete `packages/feedback` and remove `@tdrive/feedback` from `apps/web/package.json`.
3. Run `pnpm install && pnpm turbo run check test build`.

## State disposition

- **Disabled**: `send_feedback` rejects calls with `CartridgeDisabledError` and records nothing.
- **Removed**: `send_feedback` disappears from HTTP, MCP, RPC, and CLI discovery and execution.
- **Destroyed**: Operator explicitly purges stored feedback rows; removal never authorizes deletion.

# @tdrive/semantic

Removable Workers AI + Vectorize semantic search cartridge for tdrive.

## Remove the cartridge

1. Switch `apps/web/src/lib/server/cartridges/semantic.ts` to re-export `semanticOffLayer` from `@tdrive/core/semantic-off`.
2. Remove `declareVectorizeIndex` from `apps/infra/alchemy.run.ts`.
3. Delete `packages/semantic` and remove `@tdrive/semantic` from `apps/web/package.json` and `apps/infra/package.json`.
4. Run `pnpm install && pnpm turbo run check test build`.

## State disposition

- **Disabled**: `SEMANTIC_SEARCH=off` keeps Vectorize retained while skipping embedding and query calls.
- **Removed**: Semantic search falls back to keyword-only search (`semanticVerdict: "unknown"`), and no Vectorize or Workers AI calls execute.
- **Destroyed**: Requires explicit deletion of the Vectorize index; existing embeddings are derived copies rebuildable from D1 + R2 (L4).

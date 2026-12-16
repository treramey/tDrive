# @tdrive/thumbnails

Removable Cloudflare Browser Rendering site-thumbnail cartridge for tdrive.

## Remove the cartridge

1. Switch `apps/web/src/lib/server/cartridges/thumbnails.ts` to re-export `thumbnailsOffLayer` from `@tdrive/core/thumbnails-off`.
2. Delete `packages/thumbnails` and remove `@tdrive/thumbnails` from `apps/web/package.json`.
3. Run `pnpm install && pnpm turbo run check test build`.

## State disposition

- **Disabled**: No browser rendering requests run; cached R2 thumbnails remain readable.
- **Removed**: Thumbnail generation returns `{ rendered: false }` with zero Browser Rendering effects.
- **Destroyed**: Requires explicit deletion of `thumbnails/*` keys in R2; thumbnails are derived artifacts rebuildable from published sites (L4).

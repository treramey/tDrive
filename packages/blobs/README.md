# @tdrive/blobs

Cloudflare R2 object storage cartridge for tdrive file payloads, site assets, and thumbnails.

## State disposition

- **Disabled**: Not applicable for active file storage.
- **Removed**: Replaces the R2 `BlobStorePort` Layer with another object-store adapter. Production R2 objects remain retained under `retain(stage === "prod")`.
- **Destroyed**: Requires explicit operator approval and verified backup before bucket deletion. Removal never authorizes destruction.

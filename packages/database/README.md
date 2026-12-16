# @tdrive/database

Cloudflare D1 database cartridge for tdrive (authoritative durable owner for files, versions, tags, API keys, sessions, passkeys, site sessions, and indexing leases).

## State disposition

- **Disabled**: Not applicable for core file operations; D1 is the primary durable owner (L4).
- **Removed**: Detaches the D1 cartridge and replaces its Layer with another SQL vendor Layer. Existing D1 rows remain retained in Cloudflare under `retain(stage === "prod")` until migrated.
- **Destroyed**: Requires explicit operator approval and `wrangler d1 delete` / `alchemy destroy` on non-retained stages after verified backup restoration (`docs/backup-restore.md`). Removal alone never authorizes destruction.

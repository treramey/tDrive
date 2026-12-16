# tdrive

tdrive is a self-hosted personal file drive and static-site publisher built on Cloudflare Workers, R2, D1, and KV. It is forked from [aDrive](https://github.com/davis7dotsh/aDrive), originally created by [Ben Davis](https://github.com/bmdavis419).

Uploads stream directly to R2, metadata and append-only version history live in D1, and file and site bytes are served from a separate cookie-less content origin. Search combines weighted FTS5 BM25 results, a filename trigram index, and optional Workers AI plus Vectorize semantic search with reciprocal rank fusion. Shared Effect Schema contracts project onto the dashboard, HTTP API, stateless MCP, RPC, read-only Code Mode, and CLI.

## Acknowledgments

tdrive is built directly on [aDrive](https://github.com/davis7dotsh/aDrive), created by [Ben Davis](https://github.com/bmdavis419) at [davis7.sh](https://davis7.sh). The original architecture, dashboard, streaming CLI, Cloudflare Workers runtime, and security model come from his work.

## Install the CLI

Install the single-file CLI bundle without checking out the repository. Node 20 or newer is required:

```bash
curl -fsSL https://raw.githubusercontent.com/treramey/tDrive/main/scripts/install-cli.sh | bash
```

The installer writes to `~/.tdrive/bin` without `sudo`, verifies the download against the release SHA-256 checksums, and prints `PATH` instructions. Pin a specific release with `TDRIVE_CLI_VERSION=cli-v0.1.0`, update later with `tdrive upgrade` or `tdrive update`, and sign in with `tdrive login <your-drive-url>`.

## Connect MCP

The dashboard origin exposes a stateless streamable HTTP MCP endpoint at `/mcp`. Mint an API key in the dashboard and connect with a Bearer token:

```text
https://<dashboard-host>/mcp
Authorization: Bearer adr_<key>
```

Read-only keys can list, search, and read metadata. Read-write keys can upload, tag, and publish sites. MCP uploads are capped at 2 MiB. Use the CLI for larger files.

## Local setup

Requirements: Node 24.18 or newer and pnpm 11.29 or newer. The workspace pins `pnpm@12.29.0`.

```bash
pnpm install
pnpm db:migrate:local
cp apps/web/.dev.vars.example apps/web/.dev.vars
pnpm key:create:local
```

Replace the example `PASSCODE` in `apps/web/.dev.vars` with a long local-only value. Copy the API key printed by `pnpm key:create:local`, then start both local origins:

```bash
pnpm dev
```

The dashboard and API run at `http://localhost:5173/`. Public file and site bytes are served from `http://localhost:5174/` through a local streaming proxy into the same SvelteKit process so both origins share one local D1 and R2 state while the Worker enforces host separation.

### Developing over Tailscale or a LAN hostname

The dev server binds `0.0.0.0`, so other devices on your network can reach it. Set both origins in `apps/web/.dev.vars` to the exact hostname the browser uses. With Tailscale MagicDNS, check `tailscale status` and configure:

```bash
DASHBOARD_ORIGIN="http://<machine>.<tailnet>.ts.net:5173"
CONTENT_ORIGIN="http://<machine>.<tailnet>.ts.net:5174"
```

Passcode login sets a seven-day, host-only `__Host-adrive-session` cookie with `Secure`, `HttpOnly`, and `SameSite=Strict`. Browsers reject `Secure` cookies on plain-HTTP non-localhost URLs such as a Tailscale hostname, so use the generated API key in the dashboard's local HTTP fallback there. Passcode login and passkey management work on `http://localhost` and on any HTTPS dashboard origin.

### Passkeys and authentication

On HTTPS and localhost, Settings > Passkeys stores up to eight passkeys. Adding or removing a passkey requires an active browser session and the current passcode. The passcode remains the recovery method if you lose a device or remove your last passkey. `AUTH_GUARD` KV enforces rate limits and lockouts on login, passkey, and device authorization bootstrap endpoints.

### Exercise the CLI locally

In a second shell, sign in and test common file, site, and tag commands:

```bash
pnpm tdrive login http://localhost:5173 --headless
pnpm tdrive list
pnpm tdrive put ./path/to/file.pdf
pnpm tdrive put ./path/to/private.bin --private
printf 'from stdin' | pnpm tdrive put - --name note.txt
pnpm tdrive put ./report.csv --expires 2026-08-31T00:00:00Z
pnpm tdrive get <file-uuid> --output ./downloaded-file
pnpm tdrive get <file-uuid> --output - > downloaded-file
pnpm tdrive site put ./dist
pnpm tdrive site put ./dist --id <existing-site-uuid>
pnpm tdrive --json tag list
pnpm tdrive tag create reports --color '#2563eb'
pnpm tdrive tag set <file-uuid> reports important
```

`tdrive login` runs a device flow, mints a full-access API key, and saves it with mode `0600` at `$XDG_CONFIG_HOME/tdrive/config.json` or `~/.config/tdrive/config.json`. Existing `adrive/config.json` credentials are reused when no `tdrive/config.json` exists.

Uploads default to public, and HTML uploads are always public. Pass `--json` before a subcommand for JSON output. Private file links are version-scoped, signed with a deployment-only HMAC, and expire after 15 minutes.

## Checks and maintenance

Run verification checks from the repository root:

```bash
pnpm run format:check
pnpm run check
pnpm run test
pnpm run build
pnpm env:check
pnpm spec:telemetry
```

After editing Wrangler bindings in `apps/web/wrangler.jsonc`, regenerate Worker types with `pnpm --filter @tdrive/web types:worker`. After restoring canonical D1 tables locally, rebuild derived FTS search tables with `pnpm search:rebuild:local`.

## Further documentation

- [VISION.md](VISION.md): architectural commitments and decision boundaries.
- [SPEC.md](SPEC.md): Rat Stack v0.1 conformance ledger and evidence tiers.
- [docs/release.md](docs/release.md): provisioning Cloudflare resources and cutting releases.
- [docs/backup-restore.md](docs/backup-restore.md): D1 and R2 backup and recovery procedures.
- [docs/security-notes.md](docs/security-notes.md): cookie, origin, and security boundary notes.

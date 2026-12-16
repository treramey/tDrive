// @effect-diagnostics nodeBuiltinImport:off -- Landmines gate inspects test files against tracked budget entries.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

interface LandmineEntry {
  readonly file: string;
  readonly kind: string;
  readonly reason: string;
}

const baselinePath = path.resolve(
  import.meta.dirname,
  "../tools/oxlint/landmines/baseline.json"
);

const readBaseline = (): readonly LandmineEntry[] => {
  if (!existsSync(baselinePath)) {
    return [];
  }

  const parsed: unknown = JSON.parse(readFileSync(baselinePath, "utf-8"));

  if (!Array.isArray(parsed)) {
    return [];
  }

  // SAFETY: baseline.json is a repository-controlled JSON array of LandmineEntry records.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Checked Array.isArray on repo-controlled baseline JSON.
  return parsed as readonly LandmineEntry[];
};

const baseline = readBaseline();

const walkTests = (dir: string, out: string[] = []): string[] => {
  if (!existsSync(dir)) {
    return out;
  }

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      entry.name === "node_modules" ||
      entry.name === "dist" ||
      entry.name === ".svelte-kit"
    ) {
      continue;
    }

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walkTests(full, out);
    } else if (/\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(entry.name)) {
      out.push(full);
    }
  }

  return out;
};

const repoRoot = path.resolve(import.meta.dirname, "..");

const testFiles = [
  ...walkTests(path.join(repoRoot, "apps")),
  ...walkTests(path.join(repoRoot, "packages")),
];

const patterns = [
  { kind: "fixed-sleep", regex: /\b(?:Bun\.sleep|scheduler\.wait)\s*\(/u },
  { kind: "flake-retry", regex: /\bflakyTest\b|\bretry\s*:\s*[1-9]/u },
] as const;

const found = new Set<string>();
const unbudgeted: string[] = [];

const allowed = new Set(
  baseline.map((entry) => `${entry.file}::${entry.kind}`)
);

for (const file of testFiles) {
  const rel = path.relative(repoRoot, file).split(path.sep).join("/");
  const content = readFileSync(file, "utf-8");

  for (const { kind, regex } of patterns) {
    if (regex.test(content)) {
      const key = `${rel}::${kind}`;
      found.add(key);

      if (!allowed.has(key)) {
        unbudgeted.push(key);
      }
    }
  }
}

const stale = baseline.flatMap((entry) => {
  const key = `${entry.file}::${entry.kind}`;

  return found.has(key) ? [] : [key];
});

if (unbudgeted.length > 0 || stale.length > 0) {
  if (unbudgeted.length > 0) {
    process.stderr.write(
      `Unbudgeted test landmines:\n${unbudgeted.join("\n")}\n`
    );
  }

  if (stale.length > 0) {
    process.stderr.write(
      `Stale landmine baseline entries (remove them):\n${stale.join("\n")}\n`
    );
  }

  process.exit(1);
}

process.stdout.write(
  `Landmines check passed (${testFiles.length} test files, ${baseline.length} budgeted).\n`
);

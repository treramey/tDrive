// @effect-diagnostics nodeBuiltinImport:off -- Suppression audit scans source files for lint/diagnostic escapes.
import { existsSync, readFileSync, readdirSync } from "node:fs";
import path from "node:path";

const repoRoot = path.resolve(import.meta.dirname, "..");

const walk = (dir: string, out: string[] = []): string[] => {
  if (!existsSync(dir)) {
    return out;
  }

  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (
      [
        "node_modules",
        "dist",
        ".svelte-kit",
        ".turbo",
        ".alchemy",
        "anti-slop",
      ].includes(entry.name)
    ) {
      continue;
    }

    const full = path.join(dir, entry.name);

    if (entry.isDirectory()) {
      walk(full, out);
    } else if (/\.[cm]?[jt]sx?$/u.test(entry.name)) {
      out.push(full);
    }
  }

  return out;
};

const files = [
  ...walk(path.join(repoRoot, "apps")),
  ...walk(path.join(repoRoot, "packages")),
  ...walk(path.join(repoRoot, "scripts")),
];

const counts = {
  effectDiagnostics: 0,
  oxlintDisable: 0,
  safetyAssertions: 0,
  tsSuppressions: 0,
};

for (const file of files) {
  const content = readFileSync(file, "utf-8");
  counts.oxlintDisable += (content.match(/oxlint-disable/gu) ?? []).length;
  counts.effectDiagnostics += (
    content.match(/@effect-diagnostics/gu) ?? []
  ).length;
  counts.safetyAssertions += (content.match(/SAFETY:/gu) ?? []).length;
  counts.tsSuppressions += (
    content.match(/@ts-(?:expect-error|ignore|nocheck)/gu) ?? []
  ).length;
}

process.stdout.write(
  `${JSON.stringify({ filesScanned: files.length, suppressions: counts }, null, 2)}\n`
);

// @effect-diagnostics nodeBuiltinImport:off -- Telemetry generator inspects SPEC.md, vector files, and workspace links in Node.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

const VALID_EVIDENCE = new Set([
  "proved",
  "bounded-checked",
  "property-tested",
  "lint-fenced",
  "review-only",
  "not-checked",
  "inapplicable",
]);

const REQUIRED_LAWS = ["L1", "L2", "L3", "L4", "L5", "L6", "L7"] as const;

export interface LawTelemetry {
  readonly claims: number;
  readonly declaresNotChecked: boolean;
  readonly id: string;
  readonly tiers: readonly string[];
}

export interface SpecTelemetryReport {
  readonly application: string;
  readonly conformanceVectors: {
    readonly authority: number;
    readonly verdict: number;
  };
  readonly distinctTargets: number;
  readonly laws: readonly LawTelemetry[];
  readonly relativeLinks: number;
  readonly specVersion: string;
}

export interface SpecLedgerAudit {
  readonly errors: readonly string[];
  readonly report: SpecTelemetryReport;
}

const countJsonArray = (filePath: string): number => {
  if (!existsSync(filePath)) {
    return 0;
  }

  const parsed: unknown = JSON.parse(readFileSync(filePath, "utf-8"));

  return Array.isArray(parsed) ? parsed.length : 0;
};

const auditLinks = (markdown: string, repoRoot: string) => {
  const errors: string[] = [];
  const relativeTargets: string[] = [];
  const linkPattern = /\[[^\]]+\]\((?<target>[^)]+)\)/gu;

  for (const match of markdown.matchAll(linkPattern)) {
    const target = match.groups?.target;

    if (
      target === undefined ||
      target.startsWith("http://") ||
      target.startsWith("https://") ||
      target.startsWith("#")
    ) {
      continue;
    }

    const filePart = target.split("#")[0] ?? "";

    if (filePart === "") {
      continue;
    }

    relativeTargets.push(filePart);

    if (!existsSync(path.resolve(repoRoot, filePart))) {
      errors.push(`Broken SPEC.md link target: ${filePart}`);
    }
  }

  return { errors, relativeTargets };
};

const auditClaims = (markdown: string) => {
  const errors: string[] = [];
  const lawMap = new Map<string, { claims: number; tiers: Set<string> }>();

  for (const law of REQUIRED_LAWS) {
    lawMap.set(law, { claims: 0, tiers: new Set<string>() });
  }

  const claimPattern = /^- \*\*(?<law>L[1-7]),\s+`(?<tier>[^`]+)`/gmu;

  for (const match of markdown.matchAll(claimPattern)) {
    const law = match.groups?.law;
    const tier = match.groups?.tier;

    if (law === undefined || tier === undefined) {
      continue;
    }

    if (!VALID_EVIDENCE.has(tier)) {
      errors.push(`Unknown evidence label on ${law}: ${tier}`);
      continue;
    }

    const entry = lawMap.get(law);

    if (entry !== undefined) {
      entry.claims += 1;
      entry.tiers.add(tier);
    }
  }

  const laws: LawTelemetry[] = [];

  for (const lawId of REQUIRED_LAWS) {
    const entry = lawMap.get(lawId);

    if (entry === undefined || entry.claims === 0) {
      errors.push(`Missing conformance claims for ${lawId}`);
      laws.push({
        claims: 0,
        declaresNotChecked: false,
        id: lawId,
        tiers: [],
      });
    } else {
      laws.push({
        claims: entry.claims,
        declaresNotChecked: entry.tiers.has("not-checked"),
        id: lawId,
        tiers: [...entry.tiers],
      });
    }
  }

  return { errors, laws };
};

export const auditSpecLedger = (
  markdown: string,
  repoRoot: string
): SpecLedgerAudit => {
  const linkAudit = auditLinks(markdown, repoRoot);
  const claimAudit = auditClaims(markdown);

  const authorityCount = countJsonArray(
    path.join(
      repoRoot,
      "packages/capability/vectors/authority-boundary.v1.json"
    )
  );

  const verdictCount = countJsonArray(
    path.join(repoRoot, "packages/capability/vectors/verdict-lattice.v1.json")
  );

  return {
    errors: [...linkAudit.errors, ...claimAudit.errors],
    report: {
      application: "tdrive",
      conformanceVectors: {
        authority: authorityCount,
        verdict: verdictCount,
      },
      distinctTargets: new Set(linkAudit.relativeTargets).size,
      laws: claimAudit.laws,
      relativeLinks: linkAudit.relativeTargets.length,
      specVersion: "0.1",
    },
  };
};

const isMain =
  process.argv[1] !== undefined &&
  path.resolve(process.argv[1]) === path.resolve(import.meta.filename);

if (isMain) {
  const repoRoot = path.resolve(import.meta.dirname, "..");
  const specPath = path.join(repoRoot, "SPEC.md");
  const markdown = readFileSync(specPath, "utf-8");
  const { errors, report } = auditSpecLedger(markdown, repoRoot);

  if (errors.length > 0) {
    process.stderr.write(
      `SPEC.md conformance audit failed:\n${errors.join("\n")}\n`
    );
    process.exit(1);
  }

  const outFlag = process.argv.indexOf("--out");

  const outPath =
    outFlag !== -1 && process.argv[outFlag + 1] !== undefined
      ? path.resolve(
          repoRoot,
          process.argv[outFlag + 1] ?? "spec/telemetry.json"
        )
      : path.join(repoRoot, "spec/telemetry.json");

  mkdirSync(path.dirname(outPath), { recursive: true });
  const json = `${JSON.stringify(report, null, 2)}\n`;
  writeFileSync(outPath, json);
  process.stdout.write(json);
}

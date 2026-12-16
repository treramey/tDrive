// @effect-diagnostics nodeBuiltinImport:off -- Precommit validates the staged git tree in an isolated temporary checkout.
import { execFileSync } from "node:child_process";
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { homedir } from "node:os";
import path from "node:path";

const git = (args: readonly string[], cwd?: string) =>
  execFileSync("git", ["--no-optional-locks", ...args], {
    cwd,
    encoding: "utf-8",
    stdio: ["ignore", "pipe", "inherit"],
  }).trimEnd();

const root = git(["rev-parse", "--show-toplevel"]);

const indexPath = git([
  "rev-parse",
  "--path-format=absolute",
  "--git-path",
  "index",
]);

const objects = git([
  "rev-parse",
  "--path-format=absolute",
  "--git-path",
  "objects",
]);

const base = git(["rev-parse", "--verify", "HEAD"]);
const sourceIndex = readFileSync(indexPath);

const cacheHome = process.env.XDG_CACHE_HOME ?? path.join(homedir(), ".cache");

const precommitRoot = path.join(cacheHome, "tdrive", "precommit");

mkdirSync(precommitRoot, { recursive: true });

const staged = mkdtempSync(path.join(precommitRoot, "tree-"));

try {
  git(["init", "--quiet", "--template="], staged);
  writeFileSync(
    path.join(staged, ".git/objects/info/alternates"),
    `${objects}\n`
  );
  writeFileSync(path.join(staged, ".git/HEAD"), `${base}\n`);
  writeFileSync(path.join(staged, ".git/index"), sourceIndex);
  const tree = git(["write-tree"], staged);
  git(["read-tree", tree], staged);
  git(["checkout-index", "--all", "--force"], staged);
  const nodeModules = path.join(root, "node_modules");

  if (existsSync(nodeModules)) {
    execFileSync("pnpm", ["install", "--frozen-lockfile", "--offline"], {
      cwd: staged,
      stdio: "inherit",
    });
  }

  execFileSync("pnpm", ["env:check"], { cwd: staged, stdio: "inherit" });
  execFileSync("pnpm", ["run", "check"], {
    cwd: staged,
    stdio: "inherit",
  });
  execFileSync("pnpm", ["run", "test"], {
    cwd: staged,
    stdio: "inherit",
  });
  const afterIndex = readFileSync(indexPath);

  if (!afterIndex.equals(sourceIndex)) {
    throw new Error(
      "Git index changed during pre-commit validation; retry the commit."
    );
  }
} finally {
  rmSync(staged, { force: true, recursive: true });
}

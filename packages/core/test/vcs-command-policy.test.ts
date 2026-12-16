import { describe, expect, it } from "@effect/vitest";

import { applyCommandPolicy } from "../../../scripts/vcs-command-policy.js";

describe("VCS command policy fence (L7)", () => {
  const blockedCommands = [
    'git commit --no-verify -m "skip"',
    'git commit --no-veri -m "abbrev"',
    'git commit -n -m "short"',
    'git commit -nm "cluster"',
    'LEFTHOOK=0 git commit -m "env"',
    'LEFTHOOK_EXCLUDE=staged git commit -m "exclude"',
    'HUSKY=0 git commit -m "husky"',
    'git -c core.hooksPath=/tmp commit -m "hooksPath"',
    "git config core.hooksPath /tmp",
    "pnpm exec lefthook uninstall",
    "echo exit 0 > .git/hooks/pre-commit",
    "bash -c 'git commit --no-verify -m nested'",
  ] as const;

  it("blocks every hook bypass variant", () => {
    for (const command of blockedCommands) {
      const verdict = applyCommandPolicy(command);

      expect(verdict.action).toBe("block");
    }
  });

  it("allows legitimate git commands including messages mentioning -n", () => {
    const allowedCommands = [
      "git status",
      'git commit -m "document -n flag and --no-verify guard"',
      "cat .git/hooks/pre-commit",
      "pnpm turbo run check test build",
    ] as const;

    for (const command of allowedCommands) {
      const verdict = applyCommandPolicy(command);

      expect(verdict.action).toBe("allow");
    }
  });
});

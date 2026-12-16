// @effect-diagnostics nodeBuiltinImport:off -- Oxlint plugin inspects repository paths in Node.
import { isBuiltin } from "node:module";
import path from "node:path";

import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

const repoRoot = path.resolve(import.meta.dirname, "..");

const removableCartridges = [
  "semantic",
  "thumbnails",
  "sites",
  "feedback",
] as const;

const workspacePath = (filename: string) => {
  const relative = path
    .relative(repoRoot, path.resolve(filename))
    .split(path.sep)
    .join("/");

  const match = /(?:^|\/)(?<workspace>(?:apps|packages)\/.+)$/u.exec(relative);

  return match?.groups?.workspace ?? relative;
};

const isWithin = (filename: string, directory: string) =>
  filename === directory || filename.startsWith(`${directory}/`);

const getSource = (
  node:
    | ESTree.ImportDeclaration
    | ESTree.ExportNamedDeclaration
    | ESTree.ExportAllDeclaration
): string | null => {
  if (node.source === null || node.source === undefined) {
    return null;
  }

  // oxlint-disable-next-line anti-slop/no-runtime-typeof -- ESTree Literal values can be string, number, boolean, or RegExp.
  return typeof node.source.value === "string" ? node.source.value : null;
};

const noCoreAdapters = defineRule({
  create(context) {
    const file = workspacePath(context.filename);

    if (!isWithin(file, "packages/core/src")) {
      return {};
    }

    const check = (node: ESTree.Node, specifier: string | null) => {
      if (specifier === null) {
        return;
      }

      if (
        specifier.startsWith("@alchemy.run/") ||
        specifier === "alchemy" ||
        specifier.startsWith("alchemy/") ||
        specifier.startsWith("@effect/sql-") ||
        specifier === "cloudflare:workers" ||
        specifier.startsWith("@tdrive/database") ||
        specifier.startsWith("@tdrive/blobs") ||
        specifier.startsWith("@tdrive/auth") ||
        specifier.startsWith("@tdrive/semantic") ||
        specifier.startsWith("@tdrive/thumbnails") ||
        specifier.startsWith("@tdrive/sites") ||
        specifier.startsWith("@tdrive/feedback")
      ) {
        context.report({ messageId: "coreAdapter", node });
      }
    };

    return {
      ExportAllDeclaration(node) {
        check(node, getSource(node));
      },
      ExportNamedDeclaration(node) {
        check(node, getSource(node));
      },
      ImportDeclaration(node) {
        check(node, getSource(node));
      },
    };
  },
  meta: {
    docs: {
      description: "Keep provider and cartridge adapters out of packages/core.",
    },
    messages: {
      coreAdapter:
        "packages/core cannot import provider or cartridge adapters. Define a job-shaped port in core and supply the adapter Layer outside core.",
    },
    type: "problem",
  },
});

const noCrossLayerImports = defineRule({
  create(context) {
    const file = workspacePath(context.filename);

    const check = (node: ESTree.Node, specifier: string | null) => {
      if (specifier === null) {
        return;
      }

      if (
        isWithin(file, "packages/capability") &&
        specifier.startsWith("@tdrive/core")
      ) {
        context.report({ messageId: "capabilityCore", node });
      }

      if (
        isWithin(file, "packages") &&
        (specifier.startsWith("@tdrive/web") ||
          specifier.startsWith("@tdrive/infra"))
      ) {
        context.report({ messageId: "packageApp", node });
      }

      for (const cartridge of removableCartridges) {
        const pkg = `@tdrive/${cartridge}`;
        const owner = `packages/${cartridge}`;
        const seam = `apps/web/src/lib/server/cartridges/${cartridge}.ts`;

        if (
          (specifier === pkg || specifier.startsWith(`${pkg}/`)) &&
          !isWithin(file, owner) &&
          !isWithin(file, "apps/infra") &&
          file !== seam
        ) {
          context.report({
            data: { cartridge, seam },
            messageId: "cartridgeSeam",
            node,
          });
        }
      }
    };

    return {
      ExportAllDeclaration(node) {
        check(node, getSource(node));
      },
      ExportNamedDeclaration(node) {
        check(node, getSource(node));
      },
      ImportDeclaration(node) {
        check(node, getSource(node));
      },
    };
  },
  meta: {
    docs: {
      description:
        "Enforce dependency direction and removable cartridge seams (L6).",
    },
    messages: {
      capabilityCore: "packages/capability cannot import @tdrive/core.",
      cartridgeSeam:
        "Import @tdrive/{{cartridge}} only from {{seam}} or apps/infra so the cartridge remains removable (L6).",
      packageApp: "Packages cannot import apps.",
    },
    type: "problem",
  },
});

const noHandRolledSurface = defineRule({
  create(context) {
    const check = (node: ESTree.Node, specifier: string | null) => {
      if (
        specifier !== null &&
        (specifier.startsWith("@modelcontextprotocol/") ||
          specifier.startsWith("agents/mcp"))
      ) {
        context.report({ messageId: "handRolledSurface", node });
      }
    };

    return {
      ImportDeclaration(node) {
        check(node, getSource(node));
      },
    };
  },
  meta: {
    docs: {
      description:
        "Disallow hand-rolled MCP server libraries outside @tdrive/capability projections (L2).",
    },
    messages: {
      handRolledSurface:
        "Do not hand-roll MCP servers with @modelcontextprotocol/* or agents/mcp/*. Project @tdrive/core contracts with @tdrive/capability.",
    },
    type: "problem",
  },
});

const noBrowserServerImports = defineRule({
  create(context) {
    const file = workspacePath(context.filename);

    if (
      (!isWithin(file, "apps/web/src/lib/dashboard") &&
        !isWithin(file, "apps/web/src/lib/components")) ||
      /\.(?:test|spec)\.[cm]?[jt]sx?$/u.test(file)
    ) {
      return {};
    }

    const check = (node: ESTree.Node, specifier: string | null) => {
      if (specifier === null) {
        return;
      }

      if (
        isBuiltin(specifier) ||
        specifier.startsWith("node:") ||
        specifier.startsWith("$lib/server") ||
        specifier.startsWith("@alchemy.run/") ||
        specifier === "cloudflare:workers"
      ) {
        context.report({ messageId: "browserServerImport", node });
      }
    };

    return {
      ImportDeclaration(node) {
        check(node, getSource(node));
      },
    };
  },
  meta: {
    docs: {
      description:
        "Keep server modules and Node builtins out of browser dashboard modules.",
    },
    messages: {
      browserServerImport:
        "Browser modules cannot import server code, Node builtins, or cloud adapters.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "tdrive-boundaries" },
  rules: {
    "no-browser-server-imports": noBrowserServerImports,
    "no-core-adapters": noCoreAdapters,
    "no-cross-layer-imports": noCrossLayerImports,
    "no-hand-rolled-surface": noHandRolledSurface,
  },
});

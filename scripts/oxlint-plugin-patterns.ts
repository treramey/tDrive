import { definePlugin, defineRule } from "@oxlint/plugins";

const retainNeedsStagePolicy = defineRule({
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type === "Identifier" &&
          node.callee.name === "retain" &&
          node.arguments.length === 0
        ) {
          context.report({ messageId: "stagePolicy", node });
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Require an explicit stage predicate on Alchemy retain() calls (L6).",
    },
    messages: {
      stagePolicy:
        "retain() must declare a stage predicate such as retain(stage === 'prod') so ephemeral preview/test resources are not orphaned.",
    },
    type: "problem",
  },
});

const effectTryNeedsCatch = defineRule({
  create(context) {
    return {
      CallExpression(node) {
        if (
          node.callee.type === "MemberExpression" &&
          node.callee.object.type === "Identifier" &&
          node.callee.object.name === "Effect" &&
          node.callee.property.type === "Identifier" &&
          (node.callee.property.name === "try" ||
            node.callee.property.name === "tryPromise")
        ) {
          const [first] = node.arguments;

          if (first !== undefined && first.type !== "ObjectExpression") {
            context.report({ messageId: "needsCatch", node });
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Require explicit catch handlers on Effect.try / Effect.tryPromise (L3).",
    },
    messages: {
      needsCatch:
        "Effect.try and Effect.tryPromise must pass { try, catch } to preserve typed failure information (L3).",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "tdrive-patterns" },
  rules: {
    "effect-try-needs-catch": effectTryNeedsCatch,
    "retain-needs-stage-policy": retainNeedsStagePolicy,
  },
});

import { definePlugin, defineRule } from "@oxlint/plugins";
import type { ESTree } from "@oxlint/plugins";

type Comment = ESTree.Comment;

const directivePattern =
  /^(?:oxlint-(?:disable|enable)(?:-next-line|-line)?\b|@effect-diagnostics\b|@ts-(?:expect-error|ignore|nocheck)\b|\/ <reference |@vite-ignore\b|svelte-ignore\b)/u;

const safetyPattern = /^SAFETY:\s*\S/u;

const scriptFilePattern = /\.[cm]?js$/u;

const typeTagPattern =
  /^@(?:type|typedef|template|param|returns|satisfies)\s+\{.*\}(?:\s+[\w$.[\]]+)?$/u;

const isTypeAnnotation = (comment: Comment) =>
  comment.type === "Block" &&
  comment.value.startsWith("*") &&
  comment.value
    .split("\n")
    .map((line) => line.replace(/^\s*\*?\s?/u, "").trim())
    .filter((line) => line !== "")
    .every((line) => typeTagPattern.test(line));

const textOf = (comment: Comment): string =>
  comment.type === "Block"
    ? comment.value
        .split("\n")
        .map((line) => line.replace(/^\s*\*?\s?/u, ""))
        .join(" ")
        .replaceAll(/\s+/gu, " ")
        .trim()
    : comment.value.trim();

const disableDirectivePattern =
  /^(?:oxlint|eslint)-disable(?:-next-line|-line)?\b/u;

const effectDiagnosticsPattern = /^@effect-diagnostics(?:-next-line)?\b/u;

const reasonPattern = /\s--\s+\S/u;

const noComments = defineRule({
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          if (comment.type === "Shebang") {
            continue;
          }

          const text = textOf(comment);

          const raw =
            comment.type === "Line" ? comment.value.trimStart() : text;

          if (
            directivePattern.test(raw) ||
            safetyPattern.test(text) ||
            (scriptFilePattern.test(context.filename) &&
              isTypeAnnotation(comment))
          ) {
            continue;
          }

          context.report({
            loc: comment.loc,
            messageId: "comment",
          });
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Ban prose comments; allow reasoned tool directives, SAFETY invariants, and JSDoc type tags in JS.",
    },
    messages: {
      comment:
        "Prose comments are banned. Express intent in names, types, or tests; directives require `-- <reason>`, and type assertions require `SAFETY:`.",
    },
    type: "problem",
  },
});

const directiveReason = defineRule({
  create(context) {
    return {
      Program() {
        for (const comment of context.sourceCode.getAllComments()) {
          const text = textOf(comment);

          if (comment.type === "Shebang" || reasonPattern.test(text)) {
            continue;
          }

          if (disableDirectivePattern.test(text)) {
            context.report({ loc: comment.loc, messageId: "reason" });
          } else if (effectDiagnosticsPattern.test(text)) {
            context.report({ loc: comment.loc, messageId: "effectReason" });
          }
        }
      },
    };
  },
  meta: {
    docs: {
      description:
        "Require a reason after -- on every oxlint-disable and @effect-diagnostics directive.",
    },
    messages: {
      effectReason: "Effect diagnostic override requires a reason after `--`.",
      reason: "Lint override requires a reason after `--`.",
    },
    type: "problem",
  },
});

export default definePlugin({
  meta: { name: "no-comments" },
  rules: { "directive-reason": directiveReason, "no-comments": noComments },
});

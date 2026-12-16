// @effect-diagnostics anyUnknownInErrorContext:off unsafeEffectTypeAssertion:off missingEffectContext:off -- Heterogeneous code-mode projection erases capability schemas inside the Worker-safe interpreter.
import { Cause, Effect, Exit, Option, Predicate, Schema } from "effect";

import { CurrentSurface } from "./authorize.js";
import { failureSchemaOf } from "./contract.js";
import type { AnyCapability } from "./contract.js";
import type { RequirementsOf } from "./to-toolkit.js";
import { wireFailureSchema } from "./wire-failure.js";

export const ExecuteInput = Schema.Struct({
  code: Schema.String,
});

export const ExecuteResult = Schema.Struct({
  logs: Schema.Array(Schema.String),
  result: Schema.Json,
  toolCalls: Schema.Array(Schema.String),
  truncated: Schema.Boolean,
});

export class ExecuteError extends Schema.TaggedError<
  ExecuteError,
  { readonly brand: unique symbol }
>()(
  "ExecuteError",
  {
    detail: Schema.String,
    kind: Schema.Literals(["syntax", "runtime", "forbidden", "tool"]),
    logs: Schema.Array(Schema.String),
    toolCalls: Schema.Array(Schema.String),
    truncated: Schema.Boolean,
  },
  { description: "ExecuteError", httpApiStatus: 422 }
) {
  override get message(): string {
    return this.detail;
  }
}

const FORBIDDEN_PATTERN =
  /\b(?:import|require|process|globalThis|fetch|eval|Function|constructor)\b/u;

const MAX_LOGS = 50;
const MAX_CALLS = 20;

const splitTopLevel = (source: string, delimiter: string): string[] => {
  const parts: string[] = [];
  let current = "";
  let depth = 0;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charAt(i);

    if (quote !== null) {
      current += ch;

      if (ch === "\\" && i + 1 < source.length) {
        i += 1;
        current += source.charAt(i);
      } else if (ch === quote) {
        quote = null;
      }

      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
      current += ch;
    } else if (ch === "(" || ch === "{" || ch === "[") {
      depth += 1;
      current += ch;
    } else if (ch === ")" || ch === "}" || ch === "]") {
      depth -= 1;
      current += ch;
    } else if (ch === delimiter && depth === 0) {
      parts.push(current);
      current = "";
    } else {
      current += ch;
    }
  }

  if (current.trim() !== "") {
    parts.push(current);
  }

  return parts;
};

const findTopLevelOperator = (source: string, op: string): number => {
  let depth = 0;
  let quote: '"' | "'" | null = null;

  for (let i = 0; i < source.length; i += 1) {
    const ch = source.charAt(i);

    if (quote !== null) {
      if (ch === "\\" && i + 1 < source.length) {
        i += 1;
      } else if (ch === quote) {
        quote = null;
      }

      continue;
    }

    if (ch === '"' || ch === "'") {
      quote = ch;
    } else if (ch === "(" || ch === "{" || ch === "[") {
      depth += 1;
    } else if (ch === ")" || ch === "}" || ch === "]") {
      depth -= 1;
    } else if (depth === 0 && ch === op) {
      return i;
    }
  }

  return -1;
};

const parseStringLiteral = (raw: string): string | undefined => {
  let quote: '"' | "'" | null = null;

  if (raw.startsWith('"')) {
    quote = '"';
  } else if (raw.startsWith("'")) {
    quote = "'";
  }

  if (quote === null || raw.length < 2 || !raw.endsWith(quote)) {
    return undefined;
  }

  const inner = raw.slice(1, -1);

  if (quote === '"') {
    const decoded = Schema.decodeOption(Schema.fromJsonString(Schema.String))(
      raw
    );

    return Option.getOrUndefined(decoded);
  }

  return inner
    .replaceAll("\\'", "'")
    .replaceAll("\\n", "\n")
    .replaceAll("\\\\", "\\");
};

const parsePrimitiveLiteral = (expr: string): Schema.Json | undefined => {
  if (expr === "" || expr === "null" || expr === "undefined") {
    return null;
  }

  if (expr === "true") {
    return true;
  }

  if (expr === "false") {
    return false;
  }

  const str = parseStringLiteral(expr);

  if (str !== undefined) {
    return str;
  }

  if (/^-?\d+(?:\.\d+)?$/u.test(expr)) {
    return Number(expr);
  }

  return undefined;
};

const jsonAtomToString = (value: Schema.Json): string =>
  Predicate.isString(value) ? value : JSON.stringify(value);

const isJsonObject = (
  value: Schema.Json
): value is Readonly<Record<string, Schema.Json>> =>
  Predicate.isObject(value) && !Array.isArray(value);

const readPath = (
  env: ReadonlyMap<string, Schema.Json>,
  expr: string
): Schema.Json | undefined => {
  const match =
    /^(?<root>[A-Za-z_$][A-Za-z0-9_$]*)(?<rest>(?:\.[A-Za-z_$][A-Za-z0-9_$]*|\[\d+\])*)$/u.exec(
      expr
    );

  if (match === null) {
    return undefined;
  }

  const root = match.groups?.root ?? "";

  if (!env.has(root)) {
    return undefined;
  }

  let current: Schema.Json | undefined = env.get(root);

  const rest = match.groups?.rest ?? "";

  const segments = rest.matchAll(
    /\.(?<prop>[A-Za-z_$][A-Za-z0-9_$]*)|\[(?<idx>\d+)\]/gu
  );

  for (const seg of segments) {
    if (current === null || current === undefined) {
      return null;
    }

    const prop = seg.groups?.prop;
    const idx = seg.groups?.idx;

    if (idx !== undefined && Array.isArray(current)) {
      const list: readonly Schema.Json[] = current;
      current = list[Number(idx)] ?? null;
    } else if (prop !== undefined && isJsonObject(current)) {
      current = current[prop] ?? null;
    } else {
      return null;
    }
  }

  return current ?? null;
};

export const toCodeMode = <const Caps extends readonly AnyCapability[]>(
  capabilities: Caps
) => {
  const allowedCapabilities = capabilities.filter(
    ({ contract }) =>
      contract.annotations.readOnly &&
      (contract.authorization?.surfaces === undefined ||
        contract.authorization.surfaces.includes("code-mode"))
  );

  const byName = new Map<string, AnyCapability>(
    allowedCapabilities.map((capability) => [
      capability.contract.name,
      capability,
    ])
  );

  const catalog = allowedCapabilities.map(({ contract }) => ({
    description: contract.description,
    inputSchema: Schema.toJsonSchemaDocument(contract.input).schema,
    name: contract.name,
  }));

  const execute = Effect.fn("CodeMode.execute")(function* execute(
    input: typeof ExecuteInput.Type
  ): Effect.fn.Return<
    typeof ExecuteResult.Type,
    ExecuteError,
    RequirementsOf<Caps>
  > {
    const logs: string[] = [];
    const toolCalls: string[] = [];
    let truncated = false;

    const fail = (
      kind: "syntax" | "runtime" | "forbidden" | "tool",
      detail: string
    ) =>
      new ExecuteError({
        detail,
        kind,
        logs,
        toolCalls,
        truncated,
      });

    if (FORBIDDEN_PATTERN.test(input.code)) {
      return yield* fail(
        "forbidden",
        "Code mode forbids imports, fetch, eval, process, and global access"
      );
    }

    const pushLog = (line: string) => {
      if (logs.length >= MAX_LOGS) {
        truncated = true;

        return;
      }

      logs.push(line);
    };

    const env = new Map<string, Schema.Json>();

    const callTool = Effect.fnUntraced(function* callTool(
      name: string,
      rawArgs: Schema.Json
    ): Effect.fn.Return<Schema.Json, ExecuteError, RequirementsOf<Caps>> {
      if (toolCalls.length >= MAX_CALLS) {
        truncated = true;

        return yield* fail(
          "runtime",
          `Exceeded maximum tool call budget (${MAX_CALLS})`
        );
      }

      if (name === "$codemode.search") {
        const query =
          Predicate.isObject(rawArgs) &&
          !Array.isArray(rawArgs) &&
          Predicate.isString(rawArgs.query)
            ? rawArgs.query.trim().toLowerCase()
            : "";

        const matches = catalog.filter(
          (entry) =>
            query === "" ||
            entry.name.toLowerCase().includes(query) ||
            entry.description.toLowerCase().includes(query)
        );

        return yield* Schema.decodeUnknownEffect(Schema.Json)({
          matches,
          total: catalog.length,
        }).pipe(
          Effect.mapError(() => fail("runtime", "Catalog encoding failed"))
        );
      }

      const capability = byName.get(name);

      if (capability === undefined) {
        return yield* fail("tool", `Tool not reachable in code-mode: ${name}`);
      }

      toolCalls.push(name);

      const decodedExit = yield* Effect.exit(
        Schema.decodeUnknownEffect(capability.contract.input)(rawArgs ?? {})
      );

      if (Exit.isFailure(decodedExit)) {
        return yield* fail(
          "tool",
          `Invalid arguments for ${name}: ${String(Cause.squash(decodedExit.cause))}`
        );
      }

      // SAFETY: decodedExit.value passed Schema.decodeUnknownEffect(capability.contract.input).
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Heterogeneous code-mode bridge restores handler input after decoding.
      const run = capability.handler as (
        // oxlint-disable-next-line anti-slop/no-unknown-parameters -- Heterogeneous bridge passes decoded input.
        args: unknown
      ) => Effect.Effect<unknown, unknown, RequirementsOf<Caps>>;

      const exit = yield* Effect.exit(
        run(decodedExit.value).pipe(
          Effect.provideService(CurrentSurface, "code-mode")
        )
      );

      if (Exit.isSuccess(exit)) {
        const encoded = yield* Schema.encodeUnknownEffect(
          capability.contract.output
        )(exit.value).pipe(Effect.orElseSucceed(() => exit.value));

        return yield* Schema.decodeUnknownEffect(Schema.Json)(encoded).pipe(
          Effect.mapError(() => fail("runtime", "Tool output is not JSON"))
        );
      }

      const failure = Cause.squash(exit.cause);

      const wire = yield* Schema.encodeUnknownEffect(
        wireFailureSchema(failureSchemaOf(capability.contract))
      )(failure).pipe(
        Effect.orElseSucceed(() => ({
          message: failure instanceof Error ? failure.message : String(failure),
        }))
      );

      return yield* fail("tool", JSON.stringify(wire));
    });

    const evalExpr = Effect.fnUntraced(function* evalExpr(
      rawExpr: string
    ): Effect.fn.Return<Schema.Json, ExecuteError, RequirementsOf<Caps>> {
      const expr = rawExpr.trim();

      const literal = parsePrimitiveLiteral(expr);

      if (literal !== undefined) {
        return literal;
      }

      const plusIdx = findTopLevelOperator(expr, "+");

      if (plusIdx > 0) {
        const left = yield* evalExpr(expr.slice(0, plusIdx));
        const right = yield* evalExpr(expr.slice(plusIdx + 1));

        return Predicate.isNumber(left) && Predicate.isNumber(right)
          ? left + right
          : `${jsonAtomToString(left)}${jsonAtomToString(right)}`;
      }

      const toolCallMatch =
        /^(?:await\s+)?tools\.(?<target>\$codemode\.search|[A-Za-z_][A-Za-z0-9_]*)\s*\((?<args>[\s\S]*)\)$/u.exec(
          expr
        );

      if (toolCallMatch !== null) {
        const target = toolCallMatch.groups?.target ?? "";
        const argsText = (toolCallMatch.groups?.args ?? "").trim();
        const argValue = argsText === "" ? {} : yield* evalExpr(argsText);

        return yield* callTool(target, argValue);
      }

      if (expr.startsWith("[") && expr.endsWith("]")) {
        return yield* evalArray(expr.slice(1, -1).trim());
      }

      if (expr.startsWith("{") && expr.endsWith("}")) {
        return yield* evalObject(expr.slice(1, -1).trim());
      }

      const bound = readPath(env, expr);

      if (bound !== undefined) {
        return bound;
      }

      return yield* fail(
        "syntax",
        `Unsupported expression in code-mode: ${expr}`
      );
    });

    const evalArray = Effect.fnUntraced(function* evalArray(
      inner: string
    ): Effect.fn.Return<Schema.Json, ExecuteError, RequirementsOf<Caps>> {
      if (inner === "") {
        return [];
      }

      const items: Schema.Json[] = [];

      for (const part of splitTopLevel(inner, ",")) {
        items.push(yield* evalExpr(part));
      }

      return items;
    });

    const evalObject = Effect.fnUntraced(function* evalObject(
      inner: string
    ): Effect.fn.Return<Schema.Json, ExecuteError, RequirementsOf<Caps>> {
      if (inner === "") {
        return {};
      }

      const entries: [string, Schema.Json][] = [];

      for (const pair of splitTopLevel(inner, ",")) {
        const trimmed = pair.trim();

        if (trimmed === "") {
          continue;
        }

        const colonIdx = findTopLevelOperator(trimmed, ":");

        if (colonIdx === -1) {
          const shorthand = readPath(env, trimmed);

          if (shorthand === undefined) {
            return yield* fail(
              "syntax",
              `Invalid object entry in code-mode: ${trimmed}`
            );
          }

          entries.push([trimmed, shorthand]);
          continue;
        }

        const rawKey = trimmed.slice(0, colonIdx).trim();
        const key = parseStringLiteral(rawKey) ?? rawKey;
        const val = yield* evalExpr(trimmed.slice(colonIdx + 1));
        entries.push([key, val]);
      }

      return Object.fromEntries(entries);
    });

    const statements = splitTopLevel(
      input.code.replaceAll("\r\n", "\n"),
      ";"
    ).flatMap((part) => {
      const trimmed = part.trim();

      return trimmed === "" ? [] : [trimmed];
    });

    for (const stmt of statements) {
      const declMatch =
        /^(?:const|let)\s+(?<name>[A-Za-z_$][A-Za-z0-9_$]*)\s*=\s*(?<rhs>[\s\S]+)$/u.exec(
          stmt
        );

      if (declMatch !== null) {
        const name = declMatch.groups?.name ?? "";
        const rhs = declMatch.groups?.rhs ?? "";
        const value = yield* evalExpr(rhs);
        env.set(name, value);
        continue;
      }

      const logMatch = /^console\.log\s*\((?<args>[\s\S]*)\)$/u.exec(stmt);

      if (logMatch !== null) {
        const argsText = (logMatch.groups?.args ?? "").trim();
        const rendered: string[] = [];

        if (argsText !== "") {
          for (const part of splitTopLevel(argsText, ",")) {
            const val = yield* evalExpr(part);
            rendered.push(Predicate.isString(val) ? val : JSON.stringify(val));
          }
        }

        pushLog(rendered.join(" "));
        continue;
      }

      const retMatch = /^return\s+(?<expr>[\s\S]+)$/u.exec(stmt);

      if (retMatch !== null) {
        const result = yield* evalExpr(retMatch.groups?.expr ?? "");

        return {
          logs,
          result,
          toolCalls,
          truncated,
        };
      }

      yield* evalExpr(stmt);
    }

    return {
      logs,
      result: null,
      toolCalls,
      truncated,
    };
  });

  return { catalog, execute };
};

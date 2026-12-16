import {
  Console,
  Effect,
  Layer,
  Match,
  Option,
  Predicate,
  Schema,
  SchemaAST,
} from "effect";
import { Command, Flag, Prompt } from "effect/cli";

import { Approval, ApprovalDenied } from "./approval.js";
import { CurrentSurface } from "./authorize.js";
import type {
  AnyCapability,
  FailureOf,
  OutputOf,
  PlainSchema,
  RequirementsOf as CapabilityRequirementsOf,
} from "./contract.js";

export interface ToCommandOptions<Output> {
  readonly name?: string | undefined;
  readonly promptForApproval?: boolean | undefined;
  readonly render?: ((output: Output) => string) | undefined;
}

interface FieldSpec {
  readonly description: string | undefined;
  readonly kind: "string" | "number" | "boolean" | "literals" | "json";
  readonly literals: readonly string[];
  readonly optional: boolean;
}

const literalOf = (ast: SchemaAST.AST): string | undefined =>
  SchemaAST.isLiteral(ast) && Predicate.isString(ast.literal)
    ? ast.literal
    : undefined;

const describe = (field: PlainSchema): FieldSpec => {
  let ast: SchemaAST.AST = field.ast;

  let optional =
    ast.context?.isOptional === true ||
    SchemaAST.toEncoded(ast).context?.isOptional === true;

  const description = SchemaAST.resolveDescription(ast);

  if (SchemaAST.isUnion(ast)) {
    const members = ast.types.filter(
      (member) => !SchemaAST.isUndefined(member)
    );

    if (members.length < ast.types.length) {
      optional = true;
    }

    const [only] = members;

    if (members.length === 1 && only !== undefined) {
      ast = only;
    } else {
      const literals = members.map(literalOf);

      if (literals.every((literal) => literal !== undefined)) {
        return { description, kind: "literals", literals, optional };
      }

      return { description, kind: "json", literals: [], optional };
    }
  }

  const literal = literalOf(ast);

  if (literal !== undefined) {
    return { description, kind: "literals", literals: [literal], optional };
  }

  const kind = Match.value(ast).pipe(
    Match.tag("Boolean", () => "boolean" as const),
    Match.tag("Number", () => "number" as const),
    Match.tag("String", () => "string" as const),
    Match.orElse(() => "json" as const)
  );

  return { description, kind, literals: [], optional };
};

const toKebab = (name: string) =>
  name.replaceAll(/[A-Z]/gu, (letter) => `-${letter.toLowerCase()}`);

const flagFor = (name: string, field: PlainSchema) => {
  const spec = describe(field);
  const flagName = toKebab(name);

  const base = Match.value(spec.kind).pipe(
    Match.when("boolean", () =>
      Flag.Boolean(flagName).pipe(Flag.withDefault(false))
    ),
    Match.when("number", () => Flag.Finite(flagName)),
    Match.when("literals", () => Flag.Literals(flagName, spec.literals)),
    Match.when("string", () => Flag.String(flagName)),
    Match.when("json", () =>
      Flag.String(flagName).pipe(
        // SAFETY: field schema requires no decoding services, matching Flag.withSchema.
        // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Generic PlainSchema satisfies Flag.withSchema codec constraint.
        Flag.withSchema(Schema.fromJsonString(field) as never)
      )
    ),
    Match.exhaustive
  );

  const described =
    spec.description === undefined
      ? base
      : Flag.withDescription(base, spec.description);

  return spec.optional ? Flag.optional(described) : described;
};

const terminalApprovalLayer = Layer.effect(
  Approval,
  Effect.gen(function* makeTerminalApproval() {
    const context =
      yield* Effect.context<
        Effect.Services<ReturnType<typeof Prompt.Confirm>>
      >();

    return Approval.of({
      approve: Effect.fn("CliApproval.approve")(
        function* approve(capabilityName) {
          const confirmed = yield* Prompt.Confirm({
            message: `Approve ${capabilityName}?`,
          }).pipe(
            Effect.provideContext(context),
            Effect.mapError(
              () =>
                new ApprovalDenied({
                  capabilityName,
                  reason: "Approval prompt cancelled",
                })
            )
          );

          if (!confirmed) {
            return yield* new ApprovalDenied({
              capabilityName,
              reason: "Approval denied by operator",
            });
          }

          return yield* Effect.void;
        }
      ),
    });
  })
);

export const toCommand = <Cap extends AnyCapability>(
  capability: Cap,
  options: ToCommandOptions<OutputOf<Cap>["Type"]> = {}
) => {
  const { contract } = capability;

  const flagEntries = Object.entries(contract.input.fields).map(
    ([fieldName, fieldSchema]) =>
      [fieldName, flagFor(fieldName, fieldSchema)] as const
  );

  const config = Object.fromEntries(flagEntries);

  return Command.make(
    options.name ?? toKebab(contract.name),
    config,
    Effect.fn("CommandProjection.run")(function* runCommand(parsed) {
      // oxlint-disable-next-line anti-slop/no-unsafe-dictionary-type -- CLI parsed flags are reassembled dynamically for heterogeneous capability handlers.
      const input: Record<string, unknown> = {};

      for (const [key, value] of Object.entries(parsed)) {
        if (Option.isOption(value)) {
          if (Option.isSome(value)) {
            input[key] = value.value;
          }
        } else {
          input[key] = value;
        }
      }

      // SAFETY: config flags were derived from contract.input.fields.
      // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Projection boundary restores typed handler after CLI flag parsing.
      const run = capability.handler as (
        // oxlint-disable-next-line anti-slop/no-unknown-parameters -- CLI projection passes decoded flag map.
        args: unknown
      ) => Effect.Effect<
        OutputOf<Cap>["Type"],
        FailureOf<Cap>["Type"],
        CapabilityRequirementsOf<Cap>
      >;

      const base = run(input).pipe(
        Effect.provideService(CurrentSurface, "cli")
      );

      const result = yield* options.promptForApproval === true &&
      contract.needsApproval
        ? base.pipe(Effect.provide(terminalApprovalLayer))
        : base;

      const rendered =
        options.render === undefined
          ? JSON.stringify(result, null, 2)
          : options.render(result);

      yield* Console.log(rendered);
    })
  ).pipe(Command.withDescription(contract.description));
};

import { Data, Schema } from "effect";
import type { Effect } from "effect";

import { ApprovalDenied } from "./approval-denied.js";
import type { Approval } from "./approval.js";
import { AuthorizationDenied } from "./authorization-denied.js";
import type { AuthorizationSpec, Authorize } from "./authorize.js";

export interface Annotations {
  readonly readOnly: boolean;
  readonly destructive: boolean;
  readonly idempotent: boolean;
  readonly openWorld: boolean;
  readonly title?: string | undefined;
}

export type PlainSchema = Schema.Top & {
  readonly DecodingServices: never;
  readonly EncodingServices: never;
};

export type InputSchema = Schema.Struct<Record<string, PlainSchema>>;

export type HttpMethod = "DELETE" | "GET" | "PATCH" | "POST" | "PUT";

export interface HttpRoute {
  readonly method: HttpMethod;
  readonly path: `/${string}`;
}

type SegmentParam<Segment extends string> = Segment extends `:${infer Name}`
  ? Name
  : never;

export type PathParamNames<Path extends string> =
  Path extends `${infer Segment}/${infer Rest}`
    ? SegmentParam<Segment> | PathParamNames<Rest>
    : SegmentParam<Path>;

type StrayParams<Http extends HttpRoute, Input extends InputSchema> = Exclude<
  PathParamNames<Http["path"]>,
  keyof Input["fields"]
>;

export type RouteParamsCheck<
  Http,
  Input extends InputSchema,
> = Http extends HttpRoute
  ? [StrayParams<Http, Input>] extends [never]
    ? unknown
    : Readonly<
        Record<
          `path parameter :${StrayParams<Http, Input> & string} is not an input field`,
          never
        >
      >
  : unknown;

export type ApprovalRequirement<NeedsApproval extends boolean> =
  NeedsApproval extends false ? never : Approval;

export type AuthorizationRequirement<Auth> = Auth extends AuthorizationSpec
  ? Authorize
  : never;

type ApprovalFailure<
  Failure extends PlainSchema,
  NeedsApproval extends boolean,
> = NeedsApproval extends false
  ? Failure
  : Schema.Union<readonly [Failure, typeof ApprovalDenied]>;

export type FailureSchemaOf<
  Failure extends PlainSchema,
  NeedsApproval extends boolean,
  Auth extends AuthorizationSpec | undefined = undefined,
> = Auth extends AuthorizationSpec
  ? Schema.Union<
      readonly [
        ApprovalFailure<Failure, NeedsApproval>,
        typeof AuthorizationDenied,
      ]
    >
  : ApprovalFailure<Failure, NeedsApproval>;

export interface Contract<
  Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
  NeedsApproval extends boolean = false,
  Http extends HttpRoute | undefined = undefined,
  Auth extends AuthorizationSpec | undefined = undefined,
> {
  // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- Contracts contain schema objects and generic metadata, not serializable tagged domain values.
  readonly _tag: "Contract";
  readonly name: Name;
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  readonly failure: Failure;
  readonly annotations: Annotations;
  readonly needsApproval: NeedsApproval;
  readonly authorization: Auth;
  readonly http: Http;
}

export type AnyContract = Contract<
  string,
  InputSchema,
  PlainSchema,
  PlainSchema,
  boolean,
  HttpRoute | undefined,
  AuthorizationSpec | undefined
>;

export interface Capability<
  ContractType extends AnyContract,
  Requirements = never,
> {
  // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- The projection boundary pairs a generic contract with a handler; a Schema constructor cannot encode that function.
  readonly _tag: "Capability";
  readonly contract: ContractType;
  readonly handler: (
    input: ContractType["input"]["Type"]
  ) => Effect.Effect<
    ContractType["output"]["Type"],
    FailureOf<ContractType>["Type"],
    | Requirements
    | ApprovalRequirement<ContractType["needsApproval"]>
    | AuthorizationRequirement<ContractType["authorization"]>
  >;
}

export interface AnyCapability {
  // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- This erased projection interface retains only the capability discriminator and its callable boundary.
  readonly _tag: "Capability";
  readonly contract: AnyContract;
  readonly handler: (input: never) => Effect.Effect<unknown, unknown, unknown>;
}

export type ContractOf<Value> = Value extends {
  readonly contract: infer ContractType;
}
  ? ContractType
  : // oxlint-disable-next-line anti-slop-effect/no-manual-tagged-type -- This conditional type inspects an existing contract discriminator rather than declaring a new tagged value.
    Value extends { readonly _tag: "Contract" }
    ? Value
    : never;

export type NameOf<Value> =
  ContractOf<Value> extends {
    readonly name: infer Name extends string;
  }
    ? Name
    : never;

export type InputOf<Value> =
  ContractOf<Value> extends {
    readonly input: infer Input extends InputSchema;
  }
    ? Input
    : never;

export type OutputOf<Value> =
  ContractOf<Value> extends {
    readonly output: infer Output extends PlainSchema;
  }
    ? Output
    : never;

export type HttpRouteOf<Value> =
  ContractOf<Value> extends {
    readonly http: infer Route extends HttpRoute;
  }
    ? Route
    : undefined;

export type ContractFailureOf<Value> =
  ContractOf<Value> extends {
    readonly failure: infer Failure extends PlainSchema;
  }
    ? Failure
    : never;

export type FailureOf<Value> =
  ContractOf<Value> extends {
    readonly failure: infer Failure extends PlainSchema;
    readonly needsApproval: infer NeedsApproval extends boolean;
    readonly authorization: infer Auth extends AuthorizationSpec | undefined;
  }
    ? FailureSchemaOf<Failure, NeedsApproval, Auth>
    : never;

export type RequirementsOf<Value> = Value extends readonly AnyCapability[]
  ? CapabilityRequirementsOf<Value[number]>
  : CapabilityRequirementsOf<Value>;

type CapabilityRequirementsOf<Value> =
  Value extends Capability<infer ContractType, infer Requirements>
    ? | Requirements
      | ApprovalRequirement<ContractType["needsApproval"]>
      | AuthorizationRequirement<ContractType["authorization"]>
    : never;

export interface DefineContractOptions<
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema,
  NeedsApproval extends boolean = false,
  Http extends HttpRoute | undefined = undefined,
  Auth extends AuthorizationSpec | undefined = undefined,
> {
  readonly description: string;
  readonly input: Input;
  readonly output: Output;
  readonly failure: Failure;
  readonly annotations?: Partial<Annotations> | undefined;
  readonly needsApproval?: NeedsApproval | undefined;
  readonly authorization?: Auth | undefined;
  readonly http?: Http | undefined;
}

class ContractRecord extends Data.TaggedClass("Contract")<
  Omit<AnyContract, "_tag">
> {}

export const defineContract = <
  const Name extends string,
  Input extends InputSchema,
  Output extends PlainSchema,
  Failure extends PlainSchema = typeof Schema.Never,
  const NeedsApproval extends boolean = false,
  const Http extends HttpRoute | undefined = undefined,
  const Auth extends AuthorizationSpec | undefined = undefined,
>(
  name: Name,
  options: DefineContractOptions<
    Input,
    Output,
    Failure,
    NeedsApproval,
    Http,
    Auth
  > &
    RouteParamsCheck<Http, Input>
): Contract<Name, Input, Output, Failure, NeedsApproval, Http, Auth> => {
  const annotations: Annotations = {
    destructive: options.annotations?.destructive ?? false,
    idempotent: options.annotations?.idempotent ?? false,
    openWorld: options.annotations?.openWorld ?? false,
    readOnly: options.annotations?.readOnly ?? false,
    title: options.annotations?.title,
  };

  const record = new ContractRecord({
    annotations,
    authorization: options.authorization,
    description: options.description,
    failure: options.failure,
    http: options.http,
    input: options.input,
    name,
    needsApproval: options.needsApproval ?? false,
    output: options.output,
  });

  // SAFETY: ContractRecord stores the exact fields passed to defineContract; the cast restores the literal generic parameters.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion, anti-slop/no-chained-type-assertions -- Data.TaggedClass erases generic schema parameters at the constructor boundary.
  return record as unknown as Contract<
    Name,
    Input,
    Output,
    Failure,
    NeedsApproval,
    Http,
    Auth
  >;
};

export const failureSchemaOf = <ContractType extends AnyContract>(
  contract: ContractType
): FailureOf<ContractType> => {
  const withApproval: Schema.Top = contract.needsApproval
    ? Schema.Union([contract.failure, ApprovalDenied])
    : contract.failure;

  const withAuth: Schema.Top =
    contract.authorization === undefined
      ? withApproval
      : Schema.Union([withApproval, AuthorizationDenied]);

  // SAFETY: the runtime union matches FailureSchemaOf<Failure, NeedsApproval, Auth> branch for branch.
  // oxlint-disable-next-line typescript/no-unsafe-type-assertion -- Conditional schema return type cannot be narrowed by TS control flow.
  return withAuth as FailureOf<ContractType>;
};

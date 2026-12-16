import { Schema } from "effect";

export class CliFailure extends Schema.TaggedError<
  CliFailure,
  { readonly brand: unique symbol }
>()("CliFailure", {
  cause: Schema.optionalKey(Schema.Unknown),
  detail: Schema.optionalKey(Schema.String),
  message: Schema.String,
  status: Schema.optionalKey(Schema.Int),
}) {}

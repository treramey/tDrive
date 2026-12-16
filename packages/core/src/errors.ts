import { Schema } from "effect";

export class DomainValidationError extends Schema.TaggedError<
  DomainValidationError,
  { readonly brand: unique symbol }
>()(
  "DomainValidationError",
  {
    field: Schema.String,
    reason: Schema.String,
    status: Schema.Literal(400),
  },
  { httpApiStatus: 400 }
) {
  override get message(): string {
    return `${this.field}: ${this.reason}`;
  }
}

export class ResourceNotFoundError extends Schema.TaggedError<
  ResourceNotFoundError,
  { readonly brand: unique symbol }
>()(
  "ResourceNotFoundError",
  {
    id: Schema.String,
    resource: Schema.String,
    status: Schema.Literal(404),
  },
  { httpApiStatus: 404 }
) {
  override get message(): string {
    return `${this.resource} not found: ${this.id}`;
  }
}

export class ResourceConflictError extends Schema.TaggedError<
  ResourceConflictError,
  { readonly brand: unique symbol }
>()(
  "ResourceConflictError",
  {
    detail: Schema.String,
    resource: Schema.String,
    status: Schema.Literal(409),
  },
  { httpApiStatus: 409 }
) {
  override get message(): string {
    return `${this.resource} conflict: ${this.detail}`;
  }
}

export class DependencyUnavailableError extends Schema.TaggedError<
  DependencyUnavailableError,
  { readonly brand: unique symbol }
>()(
  "DependencyUnavailableError",
  {
    dependency: Schema.String,
    reason: Schema.String,
    status: Schema.Literal(503),
  },
  { httpApiStatus: 503 }
) {
  override get message(): string {
    return `${this.dependency} unavailable: ${this.reason}`;
  }
}

export class CartridgeDisabledError extends Schema.TaggedError<
  CartridgeDisabledError,
  { readonly brand: unique symbol }
>()(
  "CartridgeDisabledError",
  {
    cartridge: Schema.String,
    reason: Schema.String,
    status: Schema.Literal(501),
  },
  { httpApiStatus: 501 }
) {
  override get message(): string {
    return `Cartridge ${this.cartridge} is not installed: ${this.reason}`;
  }
}

export const TdriveDomainErrorSchema = Schema.Union([
  DomainValidationError,
  ResourceNotFoundError,
  ResourceConflictError,
  DependencyUnavailableError,
  CartridgeDisabledError,
]);

export type TdriveDomainError = typeof TdriveDomainErrorSchema.Type;

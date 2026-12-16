import { toMcpHandler } from "@tdrive/capability";
import { Effect } from "effect";

import {
  activeCapabilities,
  buildCapabilityLayer,
} from "../capabilities/runtime";
import type { AuthorizedCredential } from "../services/auth";

const mcpCapabilities = activeCapabilities.filter(({ contract }) => {
  const surfaces: readonly string[] | undefined =
    contract.authorization?.surfaces;

  return surfaces === undefined || surfaces.includes("mcp");
});

export const READ_TOOL_NAMES = mcpCapabilities
  .filter(({ contract }) => contract.annotations.readOnly)
  .map(({ contract }) => contract.name);

export const WRITE_TOOL_NAMES = mcpCapabilities
  .filter(({ contract }) => !contract.annotations.readOnly)
  .map(({ contract }) => contract.name);

export const executeProjectedMcpRpc = (
  env: Env,
  credential: AuthorizedCredential,
  rawBody: string,
  protocolHeader?: string
) => {
  const visibleCapabilities =
    credential.scope === "read-write"
      ? mcpCapabilities
      : mcpCapabilities.filter(({ contract }) => contract.annotations.readOnly);

  const projection = toMcpHandler(
    { name: "tdrive", version: "0.1.0" },
    visibleCapabilities
  );

  return projection
    .handleRpcBody(rawBody, protocolHeader)
    .pipe(Effect.provide(buildCapabilityLayer(env, credential)));
};

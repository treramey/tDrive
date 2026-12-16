import * as NodeHttpClient from "@effect/platform-node/NodeHttpClient";
import * as NodeRuntime from "@effect/platform-node/NodeRuntime";
import * as NodeServices from "@effect/platform-node/NodeServices";
import { Authorize } from "@tdrive/capability";
import { Effect } from "effect";
import { Command, Flag } from "effect/cli";

import { login, whoami } from "./commands/auth.ts";
import { feedbackCommand, owedWorkCommand } from "./commands/capabilities.ts";
import { get, list, put, rename, status } from "./commands/files.ts";
import { site } from "./commands/sites.ts";
import { tag } from "./commands/tags.ts";
import { upgrade } from "./commands/upgrade.ts";
import { findCliFailure, renderCliFailure } from "./output.ts";
import { CLI_VERSION } from "./version.ts";

const root = Command.make("tdrive", {
  json: Flag.Boolean("json").pipe(
    Flag.withDefault(false),
    Flag.withDescription("Emit JSON lines on stdout (accepted anywhere)")
  ),
}).pipe(
  Command.withDescription("A small CLI for a tdrive deployment"),
  Command.withSubcommands([
    login,
    whoami,
    status,
    list,
    put,
    get,
    rename,
    site,
    tag,
    feedbackCommand,
    owedWorkCommand,
    upgrade,
  ])
);

Command.run(root, { version: CLI_VERSION }).pipe(
  Effect.catchCause((cause) => {
    const failure = findCliFailure(cause);

    if (failure) {
      return Effect.sync(() => {
        renderCliFailure(failure);
        process.exit(1);
      });
    }

    return Effect.failCause(cause);
  }),
  Effect.provide([
    NodeServices.layer,
    NodeHttpClient.layerNodeHttp,
    Authorize.allowAll,
  ]),
  NodeRuntime.runMain
);

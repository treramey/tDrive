// @effect-diagnostics nodeBuiltinImport:off -- Synchronous fd writeSync prevents truncated JSON output before process.exit.

import { writeSync } from "node:fs";

import { Cause, Console, Schema } from "effect";

import { CliFailure } from "./errors.ts";

const isCliFailure = Schema.is(CliFailure);

const jsonMode = process.argv.includes("--json");

if (jsonMode) {
  process.argv = process.argv.filter((argument) => argument !== "--json");
}

export const wantsJson = () => jsonMode;

export const emit = <A>(value: A) =>
  Console.log(wantsJson() ? JSON.stringify(value) : String(value));

export const formatBytes = (bytes: number) => {
  if (bytes < 1024) return `${bytes} B`;
  let value = bytes;
  let unit = "B";

  for (const next of ["KB", "MB", "GB", "TB"]) {
    if (value < 1024) break;
    value /= 1024;
    unit = next;
  }

  return `${value >= 100 ? Math.round(value).toString() : value.toFixed(1)} ${unit}`;
};

// Render our own CliFailures as "hint on top, dimmed detail below" (or a
// single JSON error line in --json mode) and exit 1. Anything else — CLI
// usage/help output, genuine defects — is left to the framework's own
// reporting untouched.
export const renderCliFailure = (failure: CliFailure) => {
  // writeSync so the message can't be truncated by process.exit before an
  // async pipe drains. stdout is fd 1, stderr fd 2.
  if (wantsJson()) {
    writeSync(
      1,
      `${JSON.stringify({
        error: failure.message,
        status: failure.status,
        detail: failure.detail,
      })}\n`
    );

    return;
  }

  const tty = process.stderr.isTTY;
  const mark = tty ? "\u001b[31m✗\u001b[0m" : "✗";
  let out = `${mark} ${failure.message}\n`;

  if (failure.detail) {
    const detail = tty ? `\u001b[2m${failure.detail}\u001b[0m` : failure.detail;
    out += `  ${detail}\n`;
  }

  writeSync(2, out);
};

export const findCliFailure = (cause: unknown): CliFailure | undefined => {
  if (isCliFailure(cause)) return cause;

  if (Cause.isCause(cause)) {
    for (const reason of cause.reasons) {
      if (Cause.isFailReason(reason) && isCliFailure(reason.error)) {
        return reason.error;
      }
    }
  }

  return undefined;
};

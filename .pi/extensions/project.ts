import { applyCommandPolicy } from "../../scripts/vcs-command-policy.js";

export default function registerProjectExtension(pi: {
  readonly on: (
    event: "tool_call",
    handler: (event: {
      readonly input?: { readonly cmd?: string; readonly command?: string };
      readonly toolName?: string;
    }) => { readonly block: true; readonly reason: string } | undefined
  ) => void;
}) {
  pi.on("tool_call", (event) => {
    const command = event.input?.command ?? event.input?.cmd;

    if (typeof command !== "string") {
      return undefined;
    }

    const verdict = applyCommandPolicy(command);

    if (verdict.action === "block") {
      return { block: true, reason: verdict.reason };
    }

    return undefined;
  });
}

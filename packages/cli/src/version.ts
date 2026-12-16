// Replaced by esbuild --define at release build time; running from
// source (strip-types) leaves it undefined and falls back to "dev".
declare const __TDRIVE_VERSION__: string | undefined;

export const CLI_VERSION =
  // oxlint-disable-next-line anti-slop/no-runtime-typeof, unicorn/no-typeof-undefined -- Build-time esbuild define is absent in unbundled Node runs, where typeof avoids ReferenceError.
  typeof __TDRIVE_VERSION__ === "undefined" ? "dev" : __TDRIVE_VERSION__;

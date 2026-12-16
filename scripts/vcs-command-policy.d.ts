export declare const NONINTERACTIVE_VCS_ENV: string;
export declare const HOOK_BYPASS_REASON: string;

export type CommandPolicyResult =
  | { readonly action: "allow"; readonly command: string }
  | { readonly action: "block"; readonly reason: string };

export declare const applyCommandPolicy: (
  command: string
) => CommandPolicyResult;

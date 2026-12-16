# @tdrive/auth

Authentication guard (KV rate-limit + L3 unknown-preserving verdict) cartridge for tdrive.

## State disposition

- **Disabled**: Rate-limit guard fails closed (`unknown`) without deleting KV state.
- **Removed**: Replaces `AuthGuardPort` Layer; KV namespace remains retained in production until explicitly deleted.
- **Destroyed**: Requires explicit operator deletion of the `AuthGuardKv` namespace; rate-limit keys are ephemeral TTL counters.

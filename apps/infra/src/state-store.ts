import * as Cloudflare from "@alchemy.run/cloudflare";

export const tdriveStateStoreName = "alchemy-state-store-tdrive";

export const tdriveState = (state = Cloudflare.state) =>
  state({ workerName: tdriveStateStoreName });

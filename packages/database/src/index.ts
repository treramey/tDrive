import * as D1Client from "@effect/sql-d1/D1Client";

export { declareDatabase } from "./infra.js";

export const makeD1SqlLayer = (db: D1Client.D1ClientConfig["db"]) =>
  D1Client.layer({ db });

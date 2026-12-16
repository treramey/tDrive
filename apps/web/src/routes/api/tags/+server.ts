import { runEdge } from "$lib/server/edge";
import { decodeJson } from "$lib/server/request-json";
import {
  Auth,
  authorizeRequest,
  authorizeWriteRequest,
} from "$lib/server/services/auth";
import { Tags } from "$lib/server/services/tags";
import { TagCreateSchema } from "@tdrive/core";
import { Effect } from "effect";

import type { RequestHandler } from "./$types";

const readCreate = (request: Request) =>
  decodeJson(request, TagCreateSchema, "Tag input is invalid");

export const GET: RequestHandler = ({ cookies, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const tags = yield* Tags;
      yield* authorizeRequest(auth, request, url, cookies);

      return Response.json({ tags: yield* tags.list });
    })
  );

export const POST: RequestHandler = ({ cookies, request, url }) =>
  runEdge(
    Effect.gen(function* () {
      const auth = yield* Auth;
      const tags = yield* Tags;
      yield* authorizeWriteRequest(auth, request, url, cookies);

      const tag = yield* readCreate(request).pipe(
        Effect.flatMap((input) => tags.create(input))
      );

      return Response.json({ tag }, { status: 201 });
    })
  );

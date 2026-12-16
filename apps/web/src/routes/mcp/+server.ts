import { handleMcpRequest } from "$lib/server/mcp/handler";

import type { RequestHandler } from "./$types";

export const GET: RequestHandler = (event) => handleMcpRequest(event);
export const POST: RequestHandler = (event) => handleMcpRequest(event);
export const DELETE: RequestHandler = (event) => handleMcpRequest(event);
export const OPTIONS: RequestHandler = (event) => handleMcpRequest(event);

import { routeRequest } from "../../lib/api-core.mjs";

export async function onRequest(context) {
  const { request, env, params } = context;
  const route = Array.isArray(params.path) ? params.path[0] : params.path;

  let body = {};
  if (request.method === "POST") {
    try { body = await request.json(); } catch { body = {}; }
  }

  const { status, body: respBody } = await routeRequest(route, request.method, body, env);

  return new Response(JSON.stringify(respBody), {
    status,
    headers: { "Content-Type": "application/json" },
  });
}

import { routeRequest } from "../../lib/api-core.mjs";

export async function handler(event) {
  const route = event.queryStringParameters?.path;
  let body = {};
  if (event.body) {
    try { body = JSON.parse(event.body); } catch { body = {}; }
  }

  const { status, body: respBody } = await routeRequest(route, event.httpMethod, body, process.env);

  return {
    statusCode: status,
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(respBody),
  };
}

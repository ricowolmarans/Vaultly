import { routeRequest } from "../lib/api-core.mjs";

export default async function handler(req, res) {
  const urlPath = req.query.path || req.url.split("?")[0];
  let route = null;
  if (urlPath.includes("storage")) route = "storage";
  else if (urlPath.includes("chat")) route = "chat";
  else if (urlPath.includes("search")) route = "search";

  const { status, body } = await routeRequest(route, req.method, req.body, process.env);
  return res.status(status).json(body);
}

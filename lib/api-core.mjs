// Shared backend logic for Vercel / Netlify / Cloudflare Pages.
// Uses the HTTP-based Turso client so it runs on Node AND edge/Workers runtimes.
import { createClient } from "@libsql/client/web";

function getDb(env) {
  return createClient({
    url: env.TURSO_DATABASE_URL,
    authToken: env.TURSO_AUTH_TOKEN,
  });
}

async function handleStorage(method, body, env) {
  const db = getDb(env);
  try {
    await db.execute(`CREATE TABLE IF NOT EXISTS application_data (id TEXT PRIMARY KEY, json_payload TEXT NOT NULL)`);
  } catch (err) {
    return { status: 500, body: { error: "DB setup issue: " + err.message } };
  }

  if (method === "GET") {
    try {
      const result = await db.execute({
        sql: "SELECT json_payload FROM application_data WHERE id = :id",
        args: { id: "itemsorter_state" },
      });
      return { status: 200, body: result.rows.length > 0 ? JSON.parse(result.rows[0].json_payload) : null };
    } catch (err) {
      return { status: 500, body: { error: err.message } };
    }
  }

  if (method === "POST") {
    try {
      await db.execute({
        sql: `INSERT INTO application_data (id, json_payload) VALUES (:id, :payload) ON CONFLICT(id) DO UPDATE SET json_payload = :payload`,
        args: { id: "itemsorter_state", payload: JSON.stringify(body) },
      });
      return { status: 200, body: { ok: true } };
    } catch (err) {
      return { status: 500, body: { error: err.message } };
    }
  }

  return { status: 405, body: { error: "Method not allowed" } };
}

async function handleChat(body, env) {
  const apiKey = env.OPENROUTER_API_KEY;
  if (!apiKey) return { status: 500, body: { error: "Missing OpenRouter Key" } };
  try {
    const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
      method: "POST",
      headers: { "Content-Type": "application/json", "Authorization": `Bearer ${apiKey}`, "X-Title": "Vaultly" },
      body: JSON.stringify({ model: "openai/gpt-oss-20b:free", messages: body.messages, max_tokens: 1200 }),
    });
    const data = await response.json();
    return { status: 200, body: { reply: data.choices?.[0]?.message?.content || "No response." } };
  } catch (err) {
    return { status: 500, body: { error: err.message } };
  }
}

async function handleSearch(body, env) {
  const apiKey = env.TAVILY_API_KEY;
  if (!apiKey) return { status: 500, body: { error: "Missing Tavily Key" } };
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ api_key: apiKey, query: body.query, search_depth: "basic", max_results: 5, include_answer: true }),
    });
    const data = await response.json();
    return {
      status: 200,
      body: {
        answer: data.answer || null,
        results: (data.results || []).map(r => ({ title: r.title, url: r.url, content: r.content })),
      },
    };
  } catch (err) {
    return { status: 500, body: { error: err.message } };
  }
}

// routeName: "storage" | "chat" | "search"
// env: plain object of env vars (process.env, Netlify's process.env, or Cloudflare's context.env)
export async function routeRequest(routeName, method, body, env) {
  if (routeName === "storage") return handleStorage(method, body, env);
  if (routeName === "chat") return handleChat(body, env);
  if (routeName === "search") return handleSearch(body, env);
  return { status: 404, body: { error: "Not Found" } };
}

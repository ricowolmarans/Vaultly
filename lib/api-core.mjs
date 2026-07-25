// Shared backend logic for Vercel / Netlify / Cloudflare Pages.
// Uses the Supabase JS client (works on Node AND edge/Workers runtimes).
import { createClient } from "@supabase/supabase-js";

function getDb(env) {
  return createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, {
    auth: { persistSession: false },
  });
}

// Requires this table to already exist in Supabase (run once in the SQL editor):
//
// create table if not exists application_data (
//   id text primary key,
//   json_payload text not null
// );
async function handleStorage(method, body, env) {
  const db = getDb(env);

  if (method === "GET") {
    const { data, error } = await db
      .from("application_data")
      .select("json_payload")
      .eq("id", "itemsorter_state")
      .maybeSingle();
    if (error) return { status: 500, body: { error: error.message } };
    return { status: 200, body: data ? JSON.parse(data.json_payload) : null };
  }

  if (method === "POST") {
    const { error } = await db
      .from("application_data")
      .upsert({ id: "itemsorter_state", json_payload: JSON.stringify(body) });
    if (error) return { status: 500, body: { error: error.message } };
    return { status: 200, body: { ok: true } };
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

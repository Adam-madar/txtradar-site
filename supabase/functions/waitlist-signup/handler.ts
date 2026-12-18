// Early-access signup rules. Kept free of Deno APIs so Node can test it.
// This repo is served publicly: secrets come from the environment only.

const SITE_HOSTS = ["txtradar.com", "www.txtradar.com"];
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify";

export type Env = { turnstileSecret: string; supabaseUrl: string; serviceKey: string };
type Fetch = (url: string, init: RequestInit) => Promise<Response>;

export async function handle(req: Request, env: Env, fetchFn: Fetch): Promise<Response> {
  const origin = req.headers.get("origin") ?? "";
  const allowed = SITE_HOSTS.some((h) => origin === `https://${h}`);
  const headers: Record<string, string> = { Vary: "Origin" };
  if (allowed) {
    headers["Access-Control-Allow-Origin"] = origin;
    headers["Access-Control-Allow-Methods"] = "POST, OPTIONS";
    headers["Access-Control-Allow-Headers"] = "authorization, apikey, content-type";
  }
  const reply = (status: number, error?: string) =>
    Response.json(error ? { error } : { ok: true }, { status, headers });

  if (req.method === "OPTIONS") return new Response(null, { status: 204, headers });
  if (req.method !== "POST") return reply(405, "method_not_allowed");
  if (!allowed) return reply(403, "origin_not_allowed");

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return reply(400, "invalid_request");
  }
  if (!body || typeof body !== "object") return reply(400, "invalid_request");

  const text = (v: unknown) => (typeof v === "string" ? v.trim() : "");
  const full_name = text(body.full_name);
  const email = text(body.email).toLowerCase();
  const note = text(body.note);
  const token = text(body.token);

  if (text(body.website_hp)) return reply(400, "invalid_request"); // trap field: people never see it
  // Same length limits as the waitlist table.
  if (!full_name || full_name.length > 120 || email.length > 160 || note.length > 300 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return reply(400, "invalid_request");
  }
  if (!token || token.length > 2048) return reply(403, "check_failed");

  // Fail closed: if the check cannot run, nobody gets in unchecked.
  if (!env.turnstileSecret) {
    console.error("TURNSTILE_SECRET_KEY is not set");
    return reply(503, "check_unavailable");
  }
  let check: { success?: boolean; hostname?: string; action?: string; "error-codes"?: string[] };
  try {
    const r = await fetchFn(VERIFY_URL, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ secret: env.turnstileSecret, response: token }),
    });
    check = await r.json();
  } catch (e) {
    console.error("Turnstile unreachable:", e instanceof Error ? e.message : "unknown");
    return reply(503, "check_unavailable");
  }
  if (check.success !== true || !SITE_HOSTS.includes(check.hostname ?? "") || check.action !== "waitlist") {
    console.warn("Turnstile rejected:", check["error-codes"] ?? [], check.hostname, check.action);
    return reply(403, "check_failed");
  }

  // Only these three columns. invited_at must never come from the caller:
  // setting it would hide the request from the daily digest.
  try {
    const r = await fetchFn(`${env.supabaseUrl}/rest/v1/waitlist`, {
      method: "POST",
      headers: {
        apikey: env.serviceKey,
        Authorization: `Bearer ${env.serviceKey}`,
        "Content-Type": "application/json",
        Prefer: "return=minimal",
      },
      body: JSON.stringify({ full_name, email, note: note || null }),
    });
    if (r.ok) return reply(200);
    if (r.status === 409) return reply(409, "already_listed");
    console.error("waitlist insert failed:", r.status);
  } catch (e) {
    console.error("waitlist insert failed:", e instanceof Error ? e.message : "unknown");
  }
  return reply(502, "save_failed");
}

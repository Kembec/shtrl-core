// HTTP transport: maps requests to the link use cases and the use-case results to responses.

import { isValidCode } from "./code";
import { readConfig, type Config, type Env } from "./config";
import { clientKeyFor, createLink, resolveLink } from "./links";
import { gonePage, homePage, interstitialPage, notFoundPage } from "./pages";
import { deleteExpired } from "./store";

const NO_STORE = { "cache-control": "no-store, private" };
const SECURITY = {
  "x-content-type-options": "nosniff",
  "referrer-policy": "no-referrer",
  "x-frame-options": "DENY",
};

const REJECTION_MESSAGES: Record<string, string> = {
  empty: "Escribe una dirección.",
  too_long: "La dirección es demasiado larga.",
  malformed: "Eso no parece una dirección web completa.",
  scheme: "Solo se aceptan direcciones http o https.",
  credentials: "La dirección no puede llevar usuario ni contraseña.",
  private_host: "No se aceptan direcciones locales ni de redes privadas.",
  loop: "Esa dirección ya es un enlace de este sitio.",
  blocked: "Ese destino no está permitido.",
  ambiguous: "La dirección tiene espacios o caracteres que se pueden leer de dos maneras.",
};

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const config = readConfig(env);
    const url = new URL(request.url);
    if (url.pathname === "/" && request.method === "GET") return html(homePage(config.siteName), 200);
    if (url.pathname === "/api/links" && request.method === "POST") return handleCreate(request, env, config, url);
    const code = url.pathname.slice(1);
    if (request.method === "GET" && isValidCode(code)) return handleResolve(env, code);
    return html(notFoundPage(), 404);
  },

  async scheduled(_controller: ScheduledController, env: Env): Promise<void> {
    const config = readConfig(env);
    const now = nowSeconds();
    await deleteExpired(env.DB, now - config.cleanupGraceSeconds, now - 2 * 60 * 60);
  },
};

async function handleCreate(request: Request, env: Env, config: Config, url: URL): Promise<Response> {
  const rawUrl = await readUrlField(request);
  const address = request.headers.get("cf-connecting-ip") ?? "unknown";
  const clientKey = await clientKeyFor(address, config.clientKeySalt);
  const result = await createLink(env.DB, config, { rawUrl, clientKey, now: nowSeconds() });

  switch (result.kind) {
    case "created": {
      console.log(JSON.stringify({ event: "link_created", code: result.code }));
      const shortUrl = `${url.origin}/${result.code}`;
      return json({ code: result.code, short_url: shortUrl, expires_at: result.expiresAt }, 201);
    }
    case "rejected":
      return json({ error: result.reason, message: REJECTION_MESSAGES[result.reason] }, 422);
    case "rate_limited":
      return json(
        { error: "rate_limited", message: "Creaste demasiados enlaces. Prueba en un rato." },
        429,
        { "retry-after": String(result.retryAfter) },
      );
    case "no_code":
      return json({ error: "unavailable", message: "No se pudo crear el enlace. Prueba de nuevo." }, 503);
  }
}

async function handleResolve(env: Env, code: string): Promise<Response> {
  const result = await resolveLink(env.DB, code, nowSeconds());
  switch (result.kind) {
    case "redirect":
      return new Response(null, { status: 302, headers: { location: result.destination, ...NO_STORE, ...SECURITY } });
    case "interstitial":
      return html(interstitialPage(result.destination, result.host), 200);
    case "gone":
      return html(gonePage(), 410);
    case "not_found":
      return html(notFoundPage(), 404);
  }
}

async function readUrlField(request: Request): Promise<string> {
  const type = request.headers.get("content-type") ?? "";
  if (type.includes("application/json")) {
    const body: unknown = await request.json().catch(() => null);
    if (!body || typeof body !== "object") return "";
    const value = (body as { url?: unknown }).url;
    return typeof value === "string" ? value : "";
  }
  const form = await request.formData().catch(() => null);
  const value = form?.get("url");
  return typeof value === "string" ? value : "";
}

function json(body: unknown, status: number, extra: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", ...NO_STORE, ...SECURITY, ...extra },
  });
}

function html(body: string, status: number): Response {
  return new Response(body, {
    status,
    headers: { "content-type": "text/html; charset=utf-8", ...NO_STORE, ...SECURITY },
  });
}

function nowSeconds(): number {
  return Math.floor(Date.now() / 1000);
}

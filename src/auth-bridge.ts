type AuthIdentity = { sub?: string; email?: string };

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

function base64UrlDecode(value: string): Uint8Array {
  const normalized = value.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4);
  const binary = atob(padded);
  return Uint8Array.from(binary, (char) => char.charCodeAt(0));
}

function authError(message: string, status: number): Response {
  return new Response(JSON.stringify({ error: message }), {
    status,
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" },
  });
}

function configuredRenderOrigin(env: { RENDER_ORIGIN?: string }): string | null {
  if (!env.RENDER_ORIGIN) return null;
  try {
    const url = new URL(env.RENDER_ORIGIN);
    if (url.protocol !== "https:" || !url.hostname.endsWith(".onrender.com") || url.origin !== env.RENDER_ORIGIN) {
      return null;
    }
    return url.origin;
  } catch {
    return null;
  }
}

async function importSigningKey(secret: string, usages: KeyUsage[]): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    usages,
  );
}

/**
 * Called only after Cloudflare Access has authenticated the top-level /auth/start request.
 * The short-lived JWT is returned in the URL fragment, never in an HTTP query string.
 */
export async function createAuthRedirect(
  request: Request,
  env: { RENDER_ORIGIN?: string; SESSION_SECRET?: string },
  identity: AuthIdentity,
): Promise<Response> {
  const renderOrigin = configuredRenderOrigin(env);
  if (!renderOrigin || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32) {
    return authError("Render authentication bridge is not configured", 503);
  }

  const state = new URL(request.url).searchParams.get("state") ?? "";
  if (!/^[A-Za-z0-9_-]{20,128}$/.test(state) || !identity.sub) {
    return authError("Invalid login state or identity", 400);
  }

  const now = Math.floor(Date.now() / 1000);
  const header = base64UrlEncode(new TextEncoder().encode(JSON.stringify({ alg: "HS256", typ: "JWT" })));
  const payload = base64UrlEncode(new TextEncoder().encode(JSON.stringify({
    iss: "ta2lk-cloudflare-access-bridge",
    aud: "ta2lk-render-frontend",
    sub: identity.sub,
    iat: now,
    exp: now + 600,
    jti: crypto.randomUUID(),
  })));
  const signingInput = `${header}.${payload}`;
  const key = await importSigningKey(env.SESSION_SECRET, ["sign"]);
  const signature = new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(signingInput)));
  const token = `${signingInput}.${base64UrlEncode(signature)}`;

  const redirect = new URL(renderOrigin);
  redirect.hash = new URLSearchParams({ access_token: token, state }).toString();
  return new Response(null, {
    status: 302,
    headers: {
      location: redirect.toString(),
      "cache-control": "no-store",
      "referrer-policy": "no-referrer",
    },
  });
}

/** Verify a short-lived Render session token. Access tokens are never accepted from query parameters. */
export async function verifySessionToken(
  request: Request,
  env: { RENDER_ORIGIN?: string; SESSION_SECRET?: string },
): Promise<AuthIdentity | null> {
  const authorization = request.headers.get("Authorization") ?? "";
  if (!authorization.startsWith("Bearer ")) return null;
  const token = authorization.slice(7).trim();
  const renderOrigin = configuredRenderOrigin(env);
  if (!renderOrigin || !env.SESSION_SECRET || env.SESSION_SECRET.length < 32 || token.length > 4096) return null;

  const origin = request.headers.get("Origin");
  if (origin && origin !== renderOrigin) return null;

  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[0]))) as { alg?: string; typ?: string };
    const claims = JSON.parse(new TextDecoder().decode(base64UrlDecode(parts[1]))) as {
      iss?: string; aud?: string; sub?: string; iat?: number; exp?: number;
    };
    if (header.alg !== "HS256" || header.typ !== "JWT") return null;
    if (claims.iss !== "ta2lk-cloudflare-access-bridge" || claims.aud !== "ta2lk-render-frontend" || !claims.sub) return null;
    const now = Math.floor(Date.now() / 1000);
    if (!claims.iat || !claims.exp || claims.iat > now + 30 || claims.exp <= now || claims.exp - claims.iat > 600) return null;

    const key = await importSigningKey(env.SESSION_SECRET, ["verify"]);
    const valid = await crypto.subtle.verify(
      "HMAC",
      key,
      base64UrlDecode(parts[2]),
      new TextEncoder().encode(`${parts[0]}.${parts[1]}`),
    );
    return valid ? { sub: claims.sub } : null;
  } catch {
    return null;
  }
}

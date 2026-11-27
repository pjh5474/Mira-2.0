// Two separate bearer tokens. The Studio token (browser) only ever opens /api/studio/*; the admin token (operator, scripts) only
// opens everything else. Compared in constant time. A misconfiguration where both are equal disables Studio instead of merging them.
async function sameToken(got: string, want: string): Promise<boolean> {
  const enc = new TextEncoder();
  const [a, b] = await Promise.all([crypto.subtle.digest("SHA-256", enc.encode(got)), crypto.subtle.digest("SHA-256", enc.encode(want))]);
  const x = new Uint8Array(a), y = new Uint8Array(b);
  let diff = 0;
  for (let i = 0; i < x.length; i++) diff |= x[i]! ^ y[i]!;
  return diff === 0;
}

const bearer = (req: Request) => (req.headers.get("authorization") ?? "").replace(/^Bearer /, "");

/** Admin routes: only MIRA_API_TOKEN. With no token configured every request is refused. */
export async function adminAuthorized(req: Request, env: Env): Promise<boolean> {
  return !!env.MIRA_API_TOKEN && (await sameToken(bearer(req), env.MIRA_API_TOKEN));
}

/** Studio routes: only MIRA_STUDIO_TOKEN, and only when it is configured and different from the admin token. */
export async function studioAuthorized(req: Request, env: Env): Promise<boolean> {
  const want = env.MIRA_STUDIO_TOKEN;
  if (!want || want === env.MIRA_API_TOKEN) return false;
  return sameToken(bearer(req), want);
}

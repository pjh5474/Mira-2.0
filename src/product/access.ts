// Cloudflare Access identity for the product application (slice 1). The signed application token (Cf-Access-Jwt-Assertion) is verified:
// RS256 signature against the team's published keys, issuer, audience, expiry and not-before. Nothing is inferred from an unsigned header,
// and the email is used only to match an explicit invitation, never to infer organization membership. The domain identity is Mira's own
// user id (directory); the Access subject is only a sign-in binding to it.
export interface AccessConfig { teamDomain: string; aud: string }
export interface AccessIdentity { issuer: string; subject: string; email: string | null }
type Jwk = JsonWebKey & { kid?: string };
export type KeyFetcher = (teamDomain: string, opts?: { fresh?: boolean }) => Promise<Jwk[]>;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((s.length + 3) % 4)), (c) => c.charCodeAt(0));
const cache = new Map<string, { at: number; keys: Jwk[] }>();

// Keys are cached for 10 minutes; a token signed with a key not in the cache (Access rotated its keys) forces one refetch, at most every
// 30 seconds per team, so tokens with made-up key ids cannot turn into a stream of fetches.
export const fetchAccessKeys: KeyFetcher = async (teamDomain, opts) => {
  const hit = cache.get(teamDomain);
  if (hit && (opts?.fresh ? Date.now() - hit.at < 30_000 : Date.now() - hit.at < 10 * 60_000)) return hit.keys;
  const res = await fetch(`https://${teamDomain}/cdn-cgi/access/certs`);
  if (!res.ok) throw new Error("access keys unavailable");
  const keys = ((await res.json()) as { keys?: Jwk[] }).keys ?? [];
  cache.set(teamDomain, { at: Date.now(), keys });
  return keys;
};

export function accessConfig(env: { MIRA_ACCESS_TEAM_DOMAIN?: string; MIRA_ACCESS_AUD?: string }): AccessConfig | null {
  const teamDomain = env.MIRA_ACCESS_TEAM_DOMAIN ?? "", aud = env.MIRA_ACCESS_AUD ?? "";
  return /^[a-z0-9-]+\.cloudflareaccess\.com$/.test(teamDomain) && /^[0-9a-f]{32,128}$/.test(aud) ? { teamDomain, aud } : null;
}

export async function verifyAccessToken(token: string | null, cfg: AccessConfig, keys: KeyFetcher = fetchAccessKeys, now = Date.now()): Promise<AccessIdentity | null> {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 3) return null;
  try {
    const header = JSON.parse(new TextDecoder().decode(b64url(parts[0]!))) as { alg?: string; kid?: string };
    if (header.alg !== "RS256" || !header.kid) return null;
    const jwk = (await keys(cfg.teamDomain)).find((k) => k.kid === header.kid) ?? (await keys(cfg.teamDomain, { fresh: true })).find((k) => k.kid === header.kid);
    if (!jwk) return null;
    const key = await crypto.subtle.importKey("jwk", { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: "RS256", ext: true }, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const ok = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, b64url(parts[2]!), new TextEncoder().encode(`${parts[0]}.${parts[1]}`));
    if (!ok) return null;
    const claims = JSON.parse(new TextDecoder().decode(b64url(parts[1]!))) as { iss?: string; sub?: string; aud?: string | string[]; exp?: number; nbf?: number; email?: string };
    const t = Math.floor(now / 1000);
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (claims.iss !== `https://${cfg.teamDomain}` || !auds.includes(cfg.aud) || typeof claims.exp !== "number" || claims.exp <= t ||
        (typeof claims.nbf === "number" && claims.nbf > t + 60) || !claims.sub) return null;
    return { issuer: claims.iss, subject: claims.sub, email: typeof claims.email === "string" ? claims.email.toLowerCase() : null };
  } catch { return null; }
}

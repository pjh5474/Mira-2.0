// The one way the frontend talks to the Product API: same origin, /api/app/..., the x-mira-app header on every request (required on every
// state change), JSON bodies, and the server's error semantics kept intact. The server decides every permission; the page never does.
//   404  not found or not readable (existence is never revealed)
//   403  visible, but the action is not allowed
//   409  the state does not allow it (stale version, locked conversation, changed execution conditions, request no longer open)

export class ApiError extends Error {
  readonly status: number;
  /** The server's own message and reason, kept as technical detail; presentation.ts maps them to user wording. */
  readonly serverMessage: string;
  readonly reason?: string;
  readonly body: Record<string, unknown>;
  constructor(status: number, body: Record<string, unknown>) {
    const message = typeof body.error === "string" ? body.error : `HTTP ${status}`;
    super(message);
    this.status = status;
    this.serverMessage = message;
    this.reason = typeof body.reason === "string" ? body.reason : undefined;
    this.body = body;
  }
}

type Options = { method?: "GET" | "POST" | "PUT" | "DELETE"; json?: unknown; body?: BodyInit; signal?: AbortSignal };

export async function api<T>(path: string, o: Options = {}): Promise<T> {
  const res = await fetch("/api/app/" + path, {
    method: o.method ?? "GET",
    credentials: "same-origin",
    cache: "no-store",
    headers: { "x-mira-app": "1", ...(o.json !== undefined ? { "content-type": "application/json" } : {}) },
    body: o.json !== undefined ? JSON.stringify(o.json) : o.body,
    signal: o.signal
  });
  const data = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok) throw new ApiError(res.status, data);
  return data as T;
}

/** A binary response (OWN-01, the rendered draft preview): the bytes and the server's digest header; errors exactly as api(). */
export async function apiBlob(path: string): Promise<{ blob: Blob; sha256: string | null }> {
  const res = await fetch("/api/app/" + path, { credentials: "same-origin", cache: "no-store", headers: { "x-mira-app": "1" } });
  if (!res.ok) throw new ApiError(res.status, (await res.json().catch(() => ({}))) as Record<string, unknown>);
  return { blob: await res.blob(), sha256: res.headers.get("x-mira-sha256") };
}

/** Organization-scoped path: every content route lives under /api/app/orgs/<orgId>/. */
export const orgPath = (orgId: string, path: string) => `orgs/${encodeURIComponent(orgId)}/${path}`;

/** A file upload to a registry route: the bytes as the PUT body, the metadata as query parameters (name is the file name). */
export const uploadFile = <T>(path: string, file: File, params: Record<string, string>) =>
  api<T>(`${path}?${new URLSearchParams({ name: file.name, ...params })}`, { method: "PUT", body: file });

/** Same-origin download of a registered (non-draft) version's bytes; the server checks access and records the read. */
export const contentHref = (orgId: string, versionId: string) => "/api/app/" + orgPath(orgId, `versions/${encodeURIComponent(versionId)}/content`);

/** Idempotency key for one user submission (the ask route deduplicates on it); create it once per submission, reuse it on retry. */
export const idempotencyKey = () => crypto.randomUUID();

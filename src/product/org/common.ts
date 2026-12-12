// Shared by OrganizationStore and its feature modules: result helpers, the row type and the Seoul calendar date.
export type Fail = { ok: false; status: 400 | 403 | 404 | 409; error: string };
export const fail = (status: Fail["status"], error: string): Fail => ({ ok: false, status, error });
export const DENIED = fail(403, "not permitted");
export const NOT_FOUND = fail(404, "not found");
export const id = (prefix: string) => `${prefix}-${crypto.randomUUID()}`;
export type Row = Record<string, SqlStorageValue>;
export const seoulDate = (ms: number) => new Date(ms + 9 * 3600_000).toISOString().slice(0, 10);

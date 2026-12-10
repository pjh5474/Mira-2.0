// Control client for drive.mjs (127.0.0.1 only). Used by the nf-live-2 step scripts (copied from nf-live-1).
export const ctl = async (path, body = {}) => {
  const r = await fetch(`http://127.0.0.1:9351${path}`, { method: "POST", body: JSON.stringify(body) });
  const j = await r.json();
  if (j.error) throw new Error(j.error);
  return j.value ?? j;
};
/** An in-page Product API call: the signed-in page makes the request; only the JSON result comes back. */
export const app = (method, path, body) => ctl("/eval", { expr: `
  const r = await fetch("/api/app/" + ${JSON.stringify(path)}, { method: ${JSON.stringify(method)}, credentials: "same-origin",
    headers: { "x-mira-app": "1", ${body !== undefined ? '"content-type": "application/json"' : ""} }, ${body !== undefined ? `body: ${JSON.stringify(JSON.stringify(body))}` : ""} });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, json: j };` });
/** Upload raw bytes (base64) as a project document from the page. */
export const uploadDoc = (orgId, projectId, name, title, b64) => ctl("/eval", { expr: `
  const bytes = Uint8Array.from(atob(${JSON.stringify(b64)}), (c) => c.charCodeAt(0));
  const q = new URLSearchParams({ name: ${JSON.stringify(name)}, title: ${JSON.stringify(title)} });
  const r = await fetch("/api/app/orgs/${orgId}/projects/${projectId}/documents?" + q, { method: "PUT", credentials: "same-origin", headers: { "x-mira-app": "1" }, body: bytes });
  let j = null; try { j = await r.json(); } catch {}
  return { status: r.status, json: j };` });

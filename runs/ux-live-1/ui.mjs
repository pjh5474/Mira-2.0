// usage: node ui.mjs PORT '<js using helpers>'  — helpers injected in page: click(text, {within}), fill(labelOrPlaceholder, value), text(sel), wait(ms), has(text)
const [port, body] = process.argv.slice(2);
const helpers = `
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const vis = (e) => !!(e.offsetWidth || e.offsetHeight || e.getClientRects().length);
const root = () => document.querySelector('[role=dialog]') ?? document;
const find = (t, sel = 'button,a,[role=tab],[role=option],[role=menuitem],label,summary', scope) => [...(scope ?? root()).querySelectorAll(sel)].filter(vis).find((e) => e.textContent.trim() === t) ?? [...(scope ?? root()).querySelectorAll(sel)].filter(vis).find((e) => e.textContent.trim().includes(t));
const click = async (t, sel, scope) => { for (let i = 0; i < 20; i++) { const e = find(t, sel, scope); if (e) { e.click(); await wait(300); return true; } await wait(250); } throw new Error('not found: ' + t); };
const fill = async (l, v) => { let e; for (let i = 0; i < 20 && !e; i++) { e = [...root().querySelectorAll('textarea,input')].filter(vis).find((x) => x.getAttribute('aria-label') === l || x.placeholder === l || x.placeholder?.startsWith(l)); if (!e) await wait(250); } if (!e) throw new Error('no field ' + l);
  const proto = e.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype; Object.getOwnPropertyDescriptor(proto, 'value').set.call(e, v); e.dispatchEvent(new Event('input', { bubbles: true })); await wait(150); return true; };
const has = (t) => document.body.innerText.includes(t);
const text = (sel = 'main') => (document.querySelector(sel) ?? document.body).innerText;
`;
const r = await fetch(`http://127.0.0.1:${port}/eval`, { method: "POST", body: JSON.stringify({ expr: helpers + body }) }).then((r) => r.json());
console.log(typeof r.value === "string" ? r.value : JSON.stringify(r.value ?? r, null, 1));

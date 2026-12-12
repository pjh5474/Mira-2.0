// Focused check of the shared safe Markdown view (frontend/src/components/markdown-text.tsx): structure is rendered as elements, no HTML
// passes through, file names with underscores stay intact, and a caller's inline hook (conversation citations) keeps exact references.
import { build } from "esbuild";
import { createRequire } from "node:module";
import assert from "node:assert/strict";
const require = createRequire(import.meta.url);
const out = await build({ entryPoints: ["frontend/src/components/markdown-text.tsx"], bundle: true, write: false, format: "cjs", platform: "node", jsx: "automatic",
  external: ["react", "react/jsx-runtime"], logLevel: "silent" });
const mod = { exports: {} };
new Function("module", "exports", "require", out.outputFiles[0].text)(mod, mod.exports, require);
const { MarkdownText } = mod.exports;
const React = require("react");
const { renderToStaticMarkup } = require("react-dom/server");
const html = (props) => renderToStaticMarkup(React.createElement(MarkdownText, props));

const md = "## 기한\n\n**MVR**는 10업무일 [ev-0004].\n\n- 위임 기록 [ev-0002]\n- `HCR_SOP_002_SMG_03` 확인\n\n| 단계 | 근거 |\n|---|---|\n| FUL | 15업무일 [ev-0004] |\n\n```\nraw *not bold*\n```\n\n<script>alert(1)</script> T_KS_014_02_01";
const cite = (t, k) => t.split(/(\[ev-\d{4}\])/).map((p, i) => (/^\[ev-\d{4}\]$/.test(p) ? React.createElement("button", { key: `${k}${i}`, "data-ref": p.slice(1, -1) }, "n") : p));
const h = html({ text: md, inlineText: cite });
assert.match(h, /<p class="font-semibold">기한<\/p>/);
assert.match(h, /<strong>MVR<\/strong>/);
assert.match(h, /<ul[^>]*><li>위임 기록 <button data-ref="ev-0002">n<\/button><\/li>/);
assert.match(h, /<code[^>]*>HCR_SOP_002_SMG_03<\/code>/);
assert.match(h, /<td[^>]*>15업무일 <button data-ref="ev-0004">n<\/button><\/td>/);
assert.match(h, /<pre[^>]*><code>raw \*not bold\*<\/code><\/pre>/);
assert.equal((h.match(/data-ref="ev-0004"/g) ?? []).length, 2, "every citation keeps its exact reference");
assert.match(h, /&lt;script&gt;alert\(1\)&lt;\/script&gt; T_KS_014_02_01/, "HTML is shown as text; underscores intact");
assert.doesNotMatch(h, /<script>|<em>CR/);
console.log("markdown view: 9 checks passed");

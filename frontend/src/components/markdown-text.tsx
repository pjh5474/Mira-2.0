// The one safe Markdown view for model-written text (conversation replies, Q&A answers): headings, bold, italic, inline code, fenced code
// blocks, bullet and numbered lists, simple pipe tables and paragraphs, built as React elements (never HTML injection; links are shown as
// text). `inlineText` lets a caller replace parts of plain text runs (conversation citations become interactive buttons there, keeping their
// exact references). Anything else is shown as written.
import type { ReactNode } from "react";

type InlineText = (text: string, key: string) => ReactNode[];
const plain: InlineText = (t) => [t];
// No underscore emphasis: file names such as HCR_SOP_002 must stay intact.
const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\s][^*\n]*\*)/g;
function inline(text: string, key: string, run: InlineText): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0, i = 0;
  for (const m of text.matchAll(INLINE)) {
    out.push(...run(text.slice(at, m.index), `${key}-t${i}`));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k}>{run(t.slice(2, -2), `${k}-s`)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-muted px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{run(t.slice(1, -1), `${k}-e`)}</em>);
    at = m.index! + t.length;
  }
  out.push(...run(text.slice(at), `${key}-t${i}`));
  return out;
}
const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());
const LIST = /^\s*([-*•]|\d+[.)])\s+/;
const TABLE_ROW = /^\s*\|.*\|\s*$/;
const FENCE = /^\s*```/;

export function MarkdownText({ text, className, inlineText = plain }: { text: string; className?: string; inlineText?: InlineText }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  const il = (t: string, k: string) => inline(t, k, inlineText);
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    const key = `b${i}`;
    if (!line.trim()) { i++; continue; }
    if (FENCE.test(line)) {
      const body: string[] = [];
      i++;
      while (i < lines.length && !FENCE.test(lines[i]!)) body.push(lines[i++]!);
      i++; // the closing fence (or the end)
      blocks.push(<pre key={key} className="overflow-x-auto rounded-md bg-muted px-3 py-2 text-[0.9em]"><code>{body.join("\n")}</code></pre>);
      continue;
    }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { blocks.push(<p key={key} className="font-semibold">{il(h[2]!, key)}</p>); i++; continue; }
    if (TABLE_ROW.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? "")) {
      const head = cells(line), rows: string[][] = [];
      i += 2;
      while (i < lines.length && TABLE_ROW.test(lines[i]!)) rows.push(cells(lines[i++]!));
      blocks.push(
        <div key={key} className="overflow-x-auto"><table className="text-left text-[0.95em]">
          <thead><tr>{head.map((c, j) => <th key={j} className="border-b px-2 py-1 font-semibold">{il(c, `${key}h${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, ri) => <tr key={ri} className="border-b">{r.map((c, j) => <td key={j} className="px-2 py-1 align-top">{il(c, `${key}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
        </table></div>);
      continue;
    }
    if (LIST.test(line)) {
      const ordered = /^\s*\d/.test(line), items: string[] = [];
      while (i < lines.length && LIST.test(lines[i]!)) items.push(lines[i++]!.replace(LIST, ""));
      const L = ordered ? "ol" : "ul";
      blocks.push(<L key={key} className={ordered ? "list-decimal space-y-0.5 pl-5" : "list-disc space-y-0.5 pl-5"}>{items.map((t, j) => <li key={j}>{il(t, `${key}i${j}`)}</li>)}</L>);
      continue;
    }
    const para: string[] = [lines[i++]!]; // the current line always (a lone table-like row is text), then the rest of the paragraph
    while (i < lines.length && lines[i]!.trim() && !LIST.test(lines[i]!) && !/^#{1,4}\s/.test(lines[i]!) && !TABLE_ROW.test(lines[i]!) && !FENCE.test(lines[i]!)) para.push(lines[i++]!);
    blocks.push(<p key={key} className="whitespace-pre-wrap">{il(para.join("\n"), key)}</p>);
  }
  return <div className={className ?? "space-y-2"}>{blocks}</div>;
}

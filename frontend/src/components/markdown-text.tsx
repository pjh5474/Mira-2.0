// A small, safe Markdown view for model-written text: headings, bold, italic, inline code, bullet and numbered lists, simple pipe tables
// and paragraphs, built as React elements (never HTML injection; links are shown as text). Anything else is shown as written.
import type { ReactNode } from "react";

const INLINE = /(\*\*[^*\n]+\*\*|`[^`\n]+`|\*[^*\n]+\*|_[^_\n]+_)/g;
function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  let at = 0, i = 0;
  for (const m of text.matchAll(INLINE)) {
    out.push(text.slice(at, m.index));
    const t = m[0];
    const k = `${key}-${i++}`;
    if (t.startsWith("**")) out.push(<strong key={k}>{t.slice(2, -2)}</strong>);
    else if (t.startsWith("`")) out.push(<code key={k} className="rounded bg-muted px-1 text-[0.9em]">{t.slice(1, -1)}</code>);
    else out.push(<em key={k}>{t.slice(1, -1)}</em>);
    at = m.index! + t.length;
  }
  out.push(text.slice(at));
  return out;
}
const cells = (row: string) => row.trim().replace(/^\||\|$/g, "").split("|").map((c) => c.trim());

export function MarkdownText({ text, className }: { text: string; className?: string }) {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: ReactNode[] = [];
  for (let i = 0; i < lines.length; ) {
    const line = lines[i]!;
    const key = `b${i}`;
    if (!line.trim()) { i++; continue; }
    const h = /^(#{1,4})\s+(.*)$/.exec(line);
    if (h) { blocks.push(<p key={key} className="font-semibold">{inline(h[2]!, key)}</p>); i++; continue; }
    if (/^\s*\|.*\|\s*$/.test(line) && /^\s*\|?\s*:?-{3,}/.test(lines[i + 1] ?? "")) {
      const head = cells(line), rows: string[][] = [];
      i += 2;
      while (i < lines.length && /^\s*\|.*\|\s*$/.test(lines[i]!)) rows.push(cells(lines[i++]!));
      blocks.push(
        <div key={key} className="overflow-x-auto"><table className="text-left text-[0.95em]">
          <thead><tr>{head.map((c, j) => <th key={j} className="border-b px-2 py-1 font-semibold">{inline(c, `${key}h${j}`)}</th>)}</tr></thead>
          <tbody>{rows.map((r, ri) => <tr key={ri} className="border-b">{r.map((c, j) => <td key={j} className="px-2 py-1 align-top">{inline(c, `${key}r${ri}c${j}`)}</td>)}</tr>)}</tbody>
        </table></div>);
      continue;
    }
    const list = /^\s*([-*•]|\d+[.)])\s+/;
    if (list.test(line)) {
      const ordered = /^\s*\d/.test(line), items: string[] = [];
      while (i < lines.length && list.test(lines[i]!)) items.push(lines[i++]!.replace(list, ""));
      const L = ordered ? "ol" : "ul";
      blocks.push(<L key={key} className={ordered ? "list-decimal space-y-0.5 pl-5" : "list-disc space-y-0.5 pl-5"}>{items.map((t, j) => <li key={j}>{inline(t, `${key}i${j}`)}</li>)}</L>);
      continue;
    }
    const para: string[] = [lines[i++]!]; // the current line always (a lone table-like row is text), then the rest of the paragraph
    while (i < lines.length && lines[i]!.trim() && !list.test(lines[i]!) && !/^#{1,4}\s/.test(lines[i]!) && !/^\s*\|.*\|\s*$/.test(lines[i]!)) para.push(lines[i++]!);
    blocks.push(<p key={key} className="whitespace-pre-wrap">{inline(para.join("\n"), key)}</p>);
  }
  return <div className={className ?? "space-y-2"}>{blocks}</div>;
}

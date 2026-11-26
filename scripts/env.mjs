import { readFileSync } from "node:fs";
for (const raw of readFileSync(new URL("../.dev.vars", import.meta.url), "utf8").split(/\r?\n/)) {
	const m = /^\s*([A-Z0-9_]+)\s*=\s*(.*)$/.exec(raw);
	if (m) process.env[m[1]] ??= m[2].replace(/^["']|["']$/g, "");
}

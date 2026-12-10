"""kr-sol-1 L3: every PDF, DOCX and XLSX original is readable by the pinned Original Reader image (local, free, no network).

Run inside the local copy of the company-test Reader image (digest sha256:0596fb35...), with the corpus mounted read-only:
  MSYS_NO_PATHCONV=1 docker run --rm --network none \
    -v "$PWD/evals:/fixtures/evals:ro" -v "$PWD/runs/kr-sol-1:/work" -v "$PWD/src/runtime:/repo-runtime:ro" \
    registry.cloudflare.com/3f56ec3309aa3e1dc475e4d21acd334a/mira-original-reader@sha256:0596fb35093ec046aad4ffa197375036c91bb25227eed7a7073c6c4e939eeaee \
    /opt/mira-reader/venv/bin/python /work/reader-check.py
Each original is staged read-only exactly as the Reader stages it and read through the privilege-dropping launcher: the outline, then every
PDF page, every DOCX block window and every XLSX sheet. Writes /work/reader-check.json once.
"""

import hashlib
import json
from pathlib import Path
import shutil
import subprocess
import sys

READER = Path("/opt/mira-reader")
INPUTS = READER / "inputs"
FIXTURES = Path("/fixtures/evals/knowledge-retrieval")
OUT = Path("/work/reader-check.json")


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def read(*args):
    raw = subprocess.check_output([
        "/usr/bin/setpriv", "--reuid=10001", "--regid=10001", "--clear-groups", "--inh-caps=-all",
        "--ambient-caps=-all", "--bounding-set=-all", "--no-new-privs", sys.executable,
        "-I", "-X", "utf8", str(READER / "reader-launch.py"), *args,
    ])
    return raw


def call(kind, path, selection):
    raw = read(kind, str(path), json.dumps(selection))
    result = json.loads(raw)
    return {"selection": selection, "responseBytes": len(raw), "error": result.get("error"), "location": result.get("location"),
            "textBytes": len(result.get("text", "").encode()), "truncated": result.get("truncated"), "cells": len(result.get("cells") or [])}


def main():
    probe = read("--probe").decode().splitlines()
    expected = [sha256(Path("/repo-runtime") / name) for name in ("read-original.py", "reader-launch.py", "reader-requirements.txt", "reader-system.txt")]
    if probe != expected:
        raise SystemExit("Reader probe differs from the current repository")
    manifest = json.loads((FIXTURES / "corpus" / "manifest.json").read_text(encoding="utf-8"))["documents"]
    report = {"readerProbe": probe, "documents": []}
    for doc in manifest:
        source = (FIXTURES / doc["path"]).resolve()
        if "evaluator" in source.parts:
            raise SystemExit("Evaluator materials are never read")
        kind = source.suffix.lstrip(".").lower()
        if kind not in ("pdf", "docx", "xlsx"):
            continue
        if sha256(source) != doc["sha256"]:
            raise SystemExit(f"Fixture digest differs for {doc['id']}")
        staged = INPUTS / source.name
        shutil.copyfile(source, staged)
        staged.chmod(0o444)
        entry = {"id": doc["id"], "file": source.name, "kind": kind, "sha256": sha256(staged), "reads": []}
        outline = call(kind, staged, {})
        entry["reads"].append(outline)
        if kind == "pdf":
            pages = int(json.loads(read("pdf", str(staged), "{}"))["text"].split(":")[1])
            entry["pages"] = pages
            entry["reads"] += [call("pdf", staged, {"page": n}) for n in range(1, pages + 1)]
        elif kind == "docx":
            # The outline lists paragraph blocks ("Block N (Style): text") and tables ("Block N: table K"). Paragraph windows start at a
            # paragraph block and cover up to 12 blocks; each table is read through its own table selection, as the Reader requires.
            lines = [line for line in json.loads(read("docx", str(staged), "{}")).get("text", "").splitlines() if line.startswith("Block ")]
            paragraphs = [int(line.split()[1].rstrip(":")) for line in lines if not line.split(":", 1)[1].strip().startswith("table ")]
            tables = [line for line in lines if line.split(":", 1)[1].strip().startswith("table ")]
            entry["blocks"], entry["tables"] = len(lines), len(tables)
            start = paragraphs[0] if paragraphs else None
            while start is not None:
                entry["reads"].append(call("docx", staged, {"block": start}))
                start = next((b for b in paragraphs if b > start + 11), None)
            entry["reads"] += [call("docx", staged, {"table": k}) for k in range(1, len(tables) + 1)]
        else:
            sheets = [line.split(":")[0] for line in json.loads(read("xlsx", str(staged), "{}"))["text"].splitlines()]
            entry["sheets"] = sheets
            entry["reads"] += [call("xlsx", staged, {"sheet": name}) for name in sheets]
        entry["readable"] = all(r["error"] is None for r in entry["reads"]) and entry["reads"][0]["textBytes"] > 0 and \
            sum(r["textBytes"] + r["cells"] for r in entry["reads"][1:]) > 0
        staged.chmod(0o644)
        staged.unlink()
        report["documents"].append(entry)
        print(f"{doc['id']} {kind}: {'readable' if entry['readable'] else 'NOT READABLE'} ({len(entry['reads'])} reads)")
    report["allReadable"] = all(d["readable"] for d in report["documents"])
    with OUT.open("x", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    if not report["allReadable"]:
        raise SystemExit("At least one original is not readable")


if __name__ == "__main__":
    main()

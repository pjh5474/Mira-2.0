"""Build and verify the synthetic nf-live-3 continuation fixture in the pinned Reader image."""

import hashlib
import json
from pathlib import Path
import re
import subprocess
import sys

import docx
from lxml import etree
from docx.shared import Pt


RUN = Path(__file__).resolve().parent
SOURCES = RUN / "sources"
NAME = "site-01-email-thread"
MARKDOWN = SOURCES / f"{NAME}.md"
WORD = SOURCES / f"{NAME}.docx"
READER = Path("/opt/mira-reader")
STAGED = READER / "inputs" / WORD.name
SOURCE_HASH = "1f23cb4319e590b53ee8f57d8815e46632c2d7831f1e3a8d925903d74d366791"


def sha256(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def build(text):
    messages = re.split(r"\n\n(?=From: )", text)
    if len(messages) != 25:
        raise ValueError("Expected 25 preserved messages")
    document = docx.Document()
    normal = document.styles["Normal"]
    normal.font.name = "Calibri"
    normal.font.size = Pt(11)
    normal.paragraph_format.space_after = Pt(0)
    document.core_properties.title = "Site 01 email thread since visit 2"
    for index, message in enumerate(messages, start=1):
        paragraph = document.add_paragraph()
        paragraph.paragraph_format.keep_together = True
        sender, date, subject, body = message.split("\n", 3)
        paragraph.add_run(f"{sender}\n{date}\n{subject}").bold = True
        paragraph.add_run(f"\n{body}")
        if index < len(messages):
            # A blank body block after each third message keeps 12-block Reader windows below the byte clip.
            if index % 3 == 0:
                document.add_paragraph()
            else:
                paragraph.add_run().add_break()
    if "\n".join(p.text for p in document.paragraphs) != text:
        raise ValueError("DOCX paragraphs differ from the source")
    with WORD.open("xb") as output:
        document.save(output)


def read(*args):
    return subprocess.check_output([
        "/usr/bin/setpriv", "--reuid=10001", "--regid=10001", "--clear-groups", "--inh-caps=-all",
        "--ambient-caps=-all", "--bounding-set=-all", "--no-new-privs", sys.executable,
        "-I", "-X", "utf8", str(READER / "reader-launch.py"), *args,
    ])


def verify(text):
    import shutil

    probe = read("--probe").decode().splitlines()
    repo = RUN.parents[1] / "src" / "runtime"
    names = ["read-original.py", "reader-launch.py", "reader-requirements.txt", "reader-system.txt"]
    expected_hashes = {name: sha256(repo / name) for name in names}
    if probe != list(expected_hashes.values()):
        raise ValueError("Reader probe differs from the current repository")
    shutil.copyfile(WORD, STAGED)
    STAGED.chmod(0o444)
    if sha256(STAGED) != sha256(WORD):
        raise ValueError("Staged DOCX digest changed")

    paragraphs = [p.text for p in docx.Document(STAGED).paragraphs]
    outline = json.loads(read("docx", str(STAGED), "{}"))
    if outline["truncated"] or len(re.findall(r"(?m)^Block \d+ \(", outline["text"])) != len(paragraphs):
        raise ValueError("Reader did not expose the full block outline")
    windows = []
    reader_text = []
    for start in range(1, len(paragraphs) + 1, 12):
        end = min(start + 11, len(paragraphs))
        raw = read("docx", str(STAGED), json.dumps({"block": start}))
        result = json.loads(raw)
        expected = "\n".join(f"Block {i}: {paragraphs[i - 1]}" for i in range(start, end + 1))
        if result["text"] != expected or result["truncated"] != (end < len(paragraphs)) or len(raw) > 6500:
            raise ValueError(f"Reader output changed or clipped in window {start}–{end}")
        reader_text.append(re.sub(r"(?m)^Block \d+: ", "", result["text"]))
        windows.append({"block": start, "textBytes": len(result["text"].encode()), "responseBytes": len(raw), **result})

    reconstructed = "\n".join(reader_text)
    if "\n".join(paragraphs) != text or reconstructed.encode() != MARKDOWN.read_bytes():
        raise ValueError("Original Reader text differs from the preserved Markdown")
    headers = {field: len(re.findall(rf"(?m)^{field}: ", reconstructed)) for field in ("From", "Date", "Subject")}
    if set(headers.values()) != {25}:
        raise ValueError("Wrong count of sender, date or subject lines")
    report = {
        "markdownSha256": SOURCE_HASH, "docxSha256": sha256(WORD), "sourceBytes": len(reconstructed.encode()),
        "equalUtf8Bytes": True, "headers": headers, "bodyBlocks": len(paragraphs),
        "pythonDocx": docx.__version__, "lxml": ".".join(map(str, etree.LXML_VERSION[:3])),
        "readerProbe": expected_hashes,
        "truncationNote": "The Reader marks earlier windows truncated when more blocks follow. All returned blocks were checked for clipping.",
        "outline": outline, "windows": windows,
    }
    with (RUN / "arm-a-docx-reader-check.json").open("x", encoding="utf-8", newline="\n") as output:
        output.write(json.dumps(report, ensure_ascii=False, indent=2) + "\n")
    print(f"Exact text: {report['sourceBytes']} bytes, {headers['From']} messages, {len(paragraphs)} blocks")
    print("Reader window text bytes:", [window["textBytes"] for window in windows])


if __name__ == "__main__":
    if sha256(MARKDOWN) != SOURCE_HASH:
        raise ValueError("Unexpected preserved Markdown digest")
    source = MARKDOWN.read_bytes().decode()
    if sys.argv[1:] == ["build"]:
        build(source)
    elif sys.argv[1:] == ["verify"]:
        verify(source)
    else:
        sys.exit("Specify build or verify")

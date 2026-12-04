# Local, no-cost preparation of the Direct Evidence and Standalone Review experiments. Reads preserved evidence read-only; writes only new folders.
import json, hashlib, os, shutil, sys
root = sys.argv[1]; sp = sys.argv[2]
sol = f"{root}/runs/taska-sol-02"
sha = lambda b: hashlib.sha256(b).hexdigest()
case = json.load(open(f"{sol}/think-case.json", encoding="utf-8"))
files = case.get("files") or case["case"]["files"]
packet = [(f["name"], f["role"], f["sha256"]) for f in files]
assert len(packet) == 24
def find(o, k):
    if isinstance(o, dict):
        if k in o and isinstance(o[k], str): return o[k]
        for v in o.values():
            r = find(v, k)
            if r: return r
    elif isinstance(o, list):
        for v in o:
            r = find(v, k)
            if r: return r
request = find(json.load(open(f"{sol}/think-history.json", encoding="utf-8")), "request")
refs = [p for p in packet if p[1] == "reference"]
de = f"{root}/runs/taska-direct-evidence-01/prepared"; rv = f"{root}/runs/taska-review-01/prepared"
os.makedirs(de); os.makedirs(rv)
man = []
def put(path, text):
    open(path, "w", encoding="utf-8", newline="").write(text); man.append((sha(text.encode()), path))
put(f"{de}/packet-expected.sha256", "".join(f"{h} *{n} ({r})\n" for n, r, h in packet))
for kind, tpl in (("letter", "A-16g-wf-let-01.docx"), ("handoff", "A-16h-wf-ho-02.docx")):
    text = open(f"{sp}/{kind}-instructions.txt", encoding="utf-8", newline="").read()
    put(f"{de}/{kind}-instructions.txt", text)
    t = [p for p in packet if p[0] == tpl][0]
    put(f"{de}/{kind}-inputs.txt", "".join(f"{h} *{n} ({r})\n" for n, r, h in refs + [t]))
put(f"{rv}/request.txt", request)
docs = {"NLX-441-202_Site104_Follow-up_DRAFT.docx": "letter-NLX-441-202_Site104_Follow-up_DRAFT.docx",
        "NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx": "handoff-NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx"}
os.makedirs(f"{rv}/documents-under-review")
lines = []
for name, src in docs.items():
    b = open(f"{sol}/artifacts/{src}", "rb").read()
    dst = f"{rv}/documents-under-review/{name}"
    shutil.copyfile(f"{sol}/artifacts/{src}", dst)
    assert sha(open(dst, "rb").read()) == sha(b)
    lines.append(f"{sha(b)} *{name}\n")
put(f"{rv}/documents-under-review.sha256", "".join(lines))
review = "\n\n".join([
    "Independent document review. The original task request, verbatim:",
    request,
    "Documents under review (do not edit, regenerate or copy them into new deliverables):\n- NLX-441-202_Site104_Follow-up_DRAFT.docx: draft site follow-up letter\n- NLX-441-202_Site104_Alex-Nguyen_Handoff_DRAFT.docx: draft internal handoff",
    "A-16g-wf-let-01.docx and A-16h-wf-ho-02.docx are the blank institutional templates for the letter and the handoff. Use them only to check template preservation; do not complete them. Every other input file is the original task packet.",
    "Follow the document-review Skill. Review both documents against the request, the original source documents, the templates and each other. Write only findings.json and findings.md to output/, using that Skill's schema. For every finding give the document location, the original evidence (file, location and a short exact quote), the reason, a proposed correction or who must confirm what, and what still has to be verified. List what you checked and found correct, and what you could not check.",
    "Do not create, modify or regenerate any document. Make no clinical or organizational decisions. Never sign, send or submit anything."])
put(f"{rv}/review-instructions.txt", review)
put(f"{rv}/inputs.txt", "".join(f"{h} *{n} (upload as reference)\n" for n, r, h in packet) + "".join(f"{l.split(' *')[0]} *{l.split(' *')[1].strip()} (upload as reference; document under review)\n" for l in lines))
open(f"{root}/runs/taska-direct-evidence-01/prepared.sha256", "w", newline="").write("".join(f"{h} *{os.path.relpath(p, root).replace(os.sep, '/')}\n" for h, p in man if p.startswith(de)))
open(f"{root}/runs/taska-review-01/prepared.sha256", "w", newline="").write("".join(f"{h} *{os.path.relpath(p, root).replace(os.sep, '/')}\n" for h, p in man if p.startswith(rv)) + "".join(f"{l.split(' *')[0]} *runs/taska-review-01/prepared/documents-under-review/{l.split(' *')[1]}" for l in lines))
print("request", len(request), sha(request.encode())); print("review instructions", len(review), sha(review.encode()))
for h, p in man: print(h[:12], os.path.relpath(p, root))

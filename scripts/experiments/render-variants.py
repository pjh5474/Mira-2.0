# Document Production Quality V0: render COPIES of evaluation documents in the deployed Writer image, with and without Carlito, under
# four document variants, and measure them (render-breaks.py). No model, no network except the disposable container's font install.
#
# Host:   python render-variants.py --image <local image id> [--out runs/docx-quality/v0]
#         Copies the inputs (hashes recorded), then runs two disposable containers (docker run --rm) from the image:
#           env "deployed": the image as is;  env "carlito": the same image plus apt fonts-crosextra-carlito, installed in that container only.
#         The image itself is never modified. Then builds page contact sheets and summary.json.
# Worker: python3 render-variants.py --worker --env <name>   (inside the container; /repo read-only, /out writable)
#
# Document variants (applied to copies only; text is never changed):
#   none    as is
#   lang    Latin language of runs with Latin text and no Hangul set to en-US (w:lang w:val); East Asian language and styles unchanged
#   layout  first row of a multi-row table marked as a repeating header (w:tblHeader) when it is a shaded header row; rows of up to
#           1200 characters marked w:cantSplit; the last body paragraph before a closing valediction and the closing paragraphs (except
#           the last) marked w:keepNext + w:keepLines. Nothing else changes.
#   lang+layout  both
#   final   the combination adopted after V0 (C3 + C2 layout): lang + repeating header + closing keep, WITHOUT cantSplit
#
# V1:     python render-variants.py --v1 --writer-image <candidate writer> --judge-image <candidate judge> [--out runs/docx-quality/v1/renders]
#         Renders the same copies in the candidate images as built (no install): writer image variants none, lang, final;
#         judge image variant none (the Judge's renderer after the shared environment change).
import argparse, hashlib, json, os, re, shutil, subprocess, sys, zipfile

INPUTS = [  # label, path, role
    ("wren-r1", "runs/sim-wren/eval-1/artifacts/DRAFT - WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx", "sim-wren output (Round 1, Sonnet)"),
    ("wren-sonnet", "runs/sim-wren/writer-cmp-1/arm-A/artifacts/WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx", "sim-wren output (writer-cmp-1 Arm A)"),
    ("wren-opus", "runs/sim-wren/writer-cmp-1/arm-B/artifacts/WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx", "sim-wren output (writer-cmp-1 Arm B)"),
    ("wren-template", "evals/sim-wren/sources/TPL-MON-007-02_Follow-up-letter-template.docx", "sim-wren blank template"),
    ("kestrel-mvr", "evals/company-knowledge/sim-kestrel/T_KS_014_02_01_Monitoring_Visit_Report_V2.1.docx", "held-out blank template (Calibri, ko-KR)"),
    ("kestrel-letter", "evals/company-knowledge/sim-kestrel/T_KS_014_02_04_Monitoring_Follow-up_Letter_V2.1.docx", "held-out blank template (Calibri, ko-KR)"),
    ("ctrl-orchard", "evals/cra-monitoring/sim-orchard/site-follow-up-letter-template.docx", "control (theme fonts, en-US)"),
    ("ctrl-docprod", "evals/document-production/site-visit-follow-up-template.docx", "control (theme fonts, en-US)"),
    ("ctrl-alder", "evals/document-review/sim-alder/ALD-310_Site22_RMV-03_Report_DRAFT.docx", "control, filled (theme fonts, en-US)"),
]
PRESERVED_PDF = {  # G0: the PDFs Studio/Product rendered from these exact DOCX files in the deployed environment
    "wren-r1": "runs/sim-wren/eval-1/artifacts/7c955d83-5517-4498-bd06-0ce0ceff3ee7.pdf",
    "wren-sonnet": "runs/sim-wren/writer-cmp-1/arm-A/artifacts/WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx.preview.pdf",
    "wren-opus": "runs/sim-wren/writer-cmp-1/arm-B/artifacts/WRN-204_Site01_IMV3_Follow-up-letter_DRAFT.docx.preview.pdf",
}
VARIANTS = ["none", "lang", "layout", "lang+layout", "lang+hdr", "lang+split", "lang+keep"]
ENVS = ["deployed", "carlito"]
sha = lambda b: hashlib.sha256(b).hexdigest()

# ---------------------------------------------------------------- document transforms (worker; pure string edits of word/document.xml)
HANGUL = re.compile("[가-힣ᄀ-ᇿ㄰-㆏]")
RPR_AFTER_LANG = ("<w:eastAsianLayout", "<w:specVanish", "<w:oMath")

def _set_lang(run):
    text = "".join(re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", run))
    if not re.search("[A-Za-z]", text) or HANGUL.search(text):
        return run
    m = re.search(r"<w:rPr>(.*?)</w:rPr>", run, re.S)
    if m:
        rpr = m.group(1)
        if "<w:lang" in rpr:
            rpr2 = re.sub(r'(<w:lang\b[^>]*?)\sw:val="[^"]*"', r'\1', rpr)
            rpr2 = rpr2.replace("<w:lang", '<w:lang w:val="en-US"', 1)
        else:
            pos = min([rpr.find(t) for t in RPR_AFTER_LANG if t in rpr] or [len(rpr)])
            rpr2 = rpr[:pos] + '<w:lang w:val="en-US"/>' + rpr[pos:]
        return run[:m.start(1)] + rpr2 + run[m.end(1):]
    head = re.match(r"<w:r(?:\s[^>]*)?>", run).group(0)
    return head + '<w:rPr><w:lang w:val="en-US"/></w:rPr>' + run[len(head):]

def t_lang(x):
    return re.sub(r"<w:r(?:\s[^>]*)?>.*?</w:r>", lambda m: _set_lang(m.group(0)), x, flags=re.S)

def _add_trpr(tr, el):
    if el in tr:
        return tr
    m = re.search(r"<w:trPr>(.*?)</w:trPr>", tr, re.S)
    if m:
        return tr[:m.end(1)] + el + tr[m.end(1):]
    head = re.match(r"<w:tr(?:\s[^>]*)?>", tr).group(0)
    rest = tr[len(head):]
    pe = re.match(r"<w:tblPrEx>.*?</w:tblPrEx>", rest, re.S)
    cut = len(head) + (pe.end() if pe else 0)
    return tr[:cut] + "<w:trPr>" + el + "</w:trPr>" + tr[cut:]

def _shaded(tc):
    m = re.search(r'<w:shd\b[^>]*w:fill="([0-9A-Fa-f]{6})"', tc)
    return bool(m) and m.group(1).upper() != "FFFFFF"

def _tbl(t):
    rows = re.findall(r"<w:tr[ >].*?</w:tr>", t, re.S)
    out = t
    for i, tr in enumerate(rows):
        new = tr
        cells = re.findall(r"<w:tc>.*?</w:tc>", tr, re.S)
        if i == 0 and len(rows) > 1 and cells and all(_shaded(c) for c in cells):
            nxt = re.findall(r"<w:tc>.*?</w:tc>", rows[1], re.S)
            if not (nxt and all(_shaded(c) for c in nxt)):
                new = _add_trpr(new, "<w:tblHeader/>") if PARTS[0] else new
        if PARTS[1] and len("".join(re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", tr))) <= 1200:
            new = _add_trpr(new, "<w:cantSplit/>")
        out = out.replace(tr, new, 1)
    return out

def _keep(p):
    """Add keepNext and keepLines in schema order (pStyle, keepNext, keepLines, ...), keeping any already present."""
    m = re.search(r"<w:pPr>(.*?)</w:pPr>", p, re.S)
    if m:
        ppr = m.group(1)
        st = re.match(r"<w:pStyle\b[^>]*/>", ppr)
        lead, rest = (ppr[:st.end()], ppr[st.end():]) if st else ("", ppr)
        rest = rest.replace("<w:keepNext/>", "", 1).replace("<w:keepLines/>", "", 1)
        return p[:m.start(1)] + lead + "<w:keepNext/><w:keepLines/>" + rest + p[m.end(1):]
    head = re.match(r"<w:p(?:\s[^>]*)?>", p).group(0)
    return head + "<w:pPr><w:keepNext/><w:keepLines/></w:pPr>" + p[len(head):]

def t_layout(x):
    if "<w:tbl>" in x and x.count("<w:tbl>") == len(re.findall(r"<w:tbl>.*?</w:tbl>", x, re.S)):
        x = re.sub(r"<w:tbl>.*?</w:tbl>", lambda m: _tbl(m.group(0)), x, flags=re.S)
    tail_at = x.rfind("</w:tbl>") + len("</w:tbl>") if "</w:tbl>" in x else x.find("<w:body>")
    head, tail = x[:tail_at], x[tail_at:]
    paras = [(m.start(), m.end(), m.group(0)) for m in re.finditer(r"<w:p[ >].*?</w:p>", tail, re.S)]
    texts = ["".join(re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", p)).strip() for _, _, p in paras]
    nonempty = [i for i, t in enumerate(texts) if t]
    vale = [i for i in nonempty if len(texts[i]) <= 40 and texts[i].endswith(",")]
    if vale and PARTS[2]:
        v = vale[-1]
        before = [i for i in nonempty if i < v]
        keep = ([before[-1]] if before else []) + [i for i in nonempty if i >= v][:-1]
        for i in sorted(keep, reverse=True):
            s, e, p = paras[i]
            tail = tail[:s] + _keep(p) + tail[e:]
    return head + tail

def t_parts(hdr, split, keep):
    def f(x):
        global PARTS
        PARTS = (hdr, split, keep)
        try:
            return t_layout(t_lang(x))
        finally:
            PARTS = (True, True, True)
    return f

PARTS = (True, True, True)  # which layout components t_layout applies: header repeat, no-split rows, keep-together closing
TRANSFORMS = {"none": lambda x: x, "lang": t_lang, "layout": t_layout, "lang+layout": lambda x: t_layout(t_lang(x)),
              # each layout component alone (with the language fix), to attribute page-count effects
              "lang+hdr": t_parts(True, False, False), "lang+split": t_parts(False, True, False), "lang+keep": t_parts(False, False, True),
              "final": t_parts(True, False, True)}
ALLOWED = [r"<w:tblHeader/>", r"<w:cantSplit/>", r"<w:keepNext/>", r"<w:keepLines/>", r"<w:trPr></w:trPr>", r"<w:pPr></w:pPr>", r"<w:rPr></w:rPr>"]

def normalize(x):
    """Remove exactly what the transforms may add, to compare the remaining XML with the original."""
    x = re.sub(r'<w:lang w:val="en-US"/>', "", x)
    x = re.sub(r'(<w:lang\b[^>]*?)\sw:val="[^"]*"', r"\1", x)
    for a in ALLOWED:
        x = re.sub(a, "", x)
    return x

def transform(src, dst, variant):
    zin = zipfile.ZipFile(src)
    with zipfile.ZipFile(dst, "w", zipfile.ZIP_DEFLATED) as zout:
        for info in zin.infolist():
            data = zin.read(info.filename)
            if info.filename == "word/document.xml":
                data = TRANSFORMS[variant](data.decode("utf8")).encode("utf8")
            zout.writestr(info, data)

def structure(orig, var):
    a, b = zipfile.ZipFile(orig), zipfile.ZipFile(var)
    other = [n for n in a.namelist() if n != "word/document.xml" and a.read(n) != b.read(n)]
    da, db = a.read("word/document.xml").decode("utf8"), b.read("word/document.xml").decode("utf8")
    text = lambda x: re.findall(r"<w:t(?:\s[^>]*)?>([^<]*)</w:t>", x)
    return {"sameParts": sorted(a.namelist()) == sorted(b.namelist()), "otherPartsChanged": other, "textIdentical": text(da) == text(db),
            "xmlIdenticalExceptAllowedProperties": normalize(da) == normalize(db),
            "added": {k: db.count(k) - da.count(k) for k in ("<w:tblHeader/>", "<w:cantSplit/>", "<w:keepNext/>", "<w:keepLines/>")},
            "langEnUS": db.count('w:lang w:val="en-US"') - da.count('w:lang w:val="en-US"')}

# ---------------------------------------------------------------- worker (inside the container)
def sh(cmd, **kw):
    r = subprocess.run(cmd, capture_output=True, text=True, **kw)
    return r.stdout.strip() + (("\n" + r.stderr.strip()) if r.returncode and r.stderr.strip() else "")

def worker(env, variants=VARIANTS):
    sys.path.insert(0, "/repo/scripts/experiments")
    import importlib.util
    spec = importlib.util.spec_from_file_location("rb", "/repo/scripts/experiments/render-breaks.py")
    rb = importlib.util.module_from_spec(spec); spec.loader.exec_module(rb)
    validate = next((p for p in ["/home/agent/.claude/skills/docx/scripts/office/validate.py", "/root/.claude/skills/docx/scripts/office/validate.py",
                                 "/repo/skills/document/docx/scripts/office/validate.py"] if os.path.exists(p)), None)
    info = {"env": env, "soffice": sh(["soffice", "--version"]), "fcMatch": {q: sh(["fc-match", q]) for q in
            ["Calibri", "Calibri:lang=ko", "Calibri:lang=en", "Malgun Gothic", "Malgun Gothic:lang=ko"]},
            "packages": sh(["sh", "-c", "dpkg-query -W -f='${Package} ${Version}\\n' 'fonts-*' fontconfig libreoffice-writer libreoffice-core 2>/dev/null"]).splitlines(),
            "validatePy": validate}
    root = f"/out/{env}"
    os.makedirs(root, exist_ok=True)
    json.dump(info, open(f"{root}/environment.json", "w"), indent=1, ensure_ascii=False)
    results = {}
    for label, _, _ in INPUTS:
        orig = f"/out/inputs/{label}.docx"
        for v in variants:
            d = f"{root}/{label}/{v}"
            os.makedirs(d, exist_ok=True)
            docx = f"{d}/{label}.docx"
            transform(orig, docx, v)
            sh(["soffice", f"-env:UserInstallation=file:///tmp/lo-{env}-{label}-{v.replace('+', '_')}", "--headless", "--convert-to", "pdf", "--outdir", d, docx], timeout=180)
            pdf = f"{d}/{label}.pdf"
            rec = {"structure": structure(orig, docx)}
            if os.path.exists(pdf):
                rec["measure"] = rb.measure(docx, pdf)
                sh(["pdftoppm", "-png", "-r", "60", pdf, f"{d}/page"])
            else:
                rec["measure"] = None
            if validate:
                out = sh(["python3", "/repo/src/runtime/verify-docx.py", orig, docx, validate], cwd="/tmp")
                try:
                    checks = json.loads(out.splitlines()[-1])
                    rec["verifyDocx"] = {"hardFailures": [c["name"] for c in checks if c["hard"] and not c["pass"]]}
                except Exception as e:
                    rec["verifyDocx"] = {"error": f"{type(e).__name__}: {out[-300:]}"}
            json.dump(rec, open(f"{d}/result.json", "w"), indent=1, ensure_ascii=False)
            results[f"{label}/{v}"] = {"pages": rec["measure"] and rec["measure"]["pages"], "breaks": rec["measure"] and rec["measure"]["breaks"]["total"]}
    print(json.dumps(results))

def sheets():
    from PIL import Image, ImageDraw
    for label, _, _ in INPUTS:
        rows = []
        envs = [e for e in sorted(os.listdir("/out")) if os.path.exists(f"/out/{e}/environment.json")]
        for env in envs:
            for v in [v for v in TRANSFORMS if os.path.isdir(f"/out/{env}/{label}/{v}")]:
                d = f"/out/{env}/{label}/{v}"
                pages = sorted(f for f in os.listdir(d) if f.startswith("page") and f.endswith(".png")) if os.path.isdir(d) else []
                rows.append((f"{env} / {v}", [Image.open(os.path.join(d, p)).convert("RGB") for p in pages]))
        if not any(r[1] for r in rows):
            continue
        tw = max((im.width for _, ims in rows for im in ims), default=1)
        th = max((im.height for _, ims in rows for im in ims), default=1)
        cols = max(len(ims) for _, ims in rows)
        sheet = Image.new("RGB", (160 + cols * (tw + 10), len(rows) * (th + 10)), "white")
        dr = ImageDraw.Draw(sheet)
        for r, (name, ims) in enumerate(rows):
            dr.text((6, r * (th + 10) + th // 2), name, fill="black")
            for c, im in enumerate(ims):
                sheet.paste(im, (160 + c * (tw + 10), r * (th + 10)))
                dr.rectangle([160 + c * (tw + 10), r * (th + 10), 160 + c * (tw + 10) + im.width - 1, r * (th + 10) + im.height - 1], outline="gray")
        sheet.save(f"/out/sheet-{label}.png")

# ---------------------------------------------------------------- host
def copy_inputs(out, repo, images):
    out = os.path.abspath(out)
    if os.path.exists(out):
        sys.exit(f"STOP: {out} exists; output is written once")
    os.makedirs(f"{out}/inputs")
    manifest = []
    for label, path, role in INPUTS:
        b = open(os.path.join(repo, path), "rb").read()
        open(f"{out}/inputs/{label}.docx", "wb").write(b)
        manifest.append({"label": label, "source": path, "role": role, "sha256": sha(b), "size": len(b)})
    ids = {}
    for name, image in images.items():
        img = json.loads(subprocess.run(["docker", "image", "inspect", image], capture_output=True, text=True, check=True).stdout)[0]
        ids[name] = {"ref": image, "id": img["Id"], "repoDigests": img.get("RepoDigests"), "created": img.get("Created")}
    json.dump({"images" if len(ids) > 1 else "image": ids if len(ids) > 1 else next(iter(ids.values())), "inputs": manifest},
              open(f"{out}/inputs.json", "w"), indent=1)
    return out

def docker_base(image, out, repo):
    return ["docker", "run", "--rm", "--user", "root", "--entrypoint", "sh", "-e", "HOME=/tmp/home",
            "-v", f"{os.path.abspath(repo)}:/repo:ro", "-v", f"{out}:/out", image, "-c"]

def host_v1(writer, judge, out, repo):
    out = copy_inputs(out, repo, {"writer": writer, "judge": judge})
    run = "mkdir -p /tmp/home && python3 /repo/scripts/experiments/render-variants.py --worker --env "
    for env, image, variants in (("candidate-writer", writer, "none,lang,final"), ("candidate-judge", judge, "none")):
        r = subprocess.run(docker_base(image, out, repo) + [run + env + " --variants " + variants], capture_output=True, text=True)
        print(env, r.returncode, (r.stderr or "")[-600:])
        if r.returncode:
            sys.exit(f"STOP: worker {env} failed")
    subprocess.run(docker_base(writer, out, repo) + ["python3 /repo/scripts/experiments/render-variants.py --sheets"], check=True)

def host(image, out, repo):
    out = copy_inputs(out, repo, {"image": image})
    base = docker_base(image, out, repo)
    run = "mkdir -p /tmp/home && python3 /repo/scripts/experiments/render-variants.py --worker --env "
    install = ("apt-get update -qq >/dev/null && DEBIAN_FRONTEND=noninteractive apt-get install -y -qq --no-install-recommends fonts-crosextra-carlito >/dev/null "
               "&& fc-cache -f >/dev/null && ")
    for env, prefix in (("deployed", ""), ("carlito", install)):
        r = subprocess.run(base + [prefix + run + env], capture_output=True, text=True)
        print(env, r.returncode, (r.stdout or "")[-400:], (r.stderr or "")[-600:])
        if r.returncode:
            sys.exit(f"STOP: worker {env} failed")
    subprocess.run(base + ["python3 /repo/scripts/experiments/render-variants.py --sheets"], check=True)

if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--image"); ap.add_argument("--out", default="runs/docx-quality/v0"); ap.add_argument("--repo", default=".")
    ap.add_argument("--worker", action="store_true"); ap.add_argument("--env"); ap.add_argument("--sheets", action="store_true")
    ap.add_argument("--variants"); ap.add_argument("--v1", action="store_true"); ap.add_argument("--writer-image"); ap.add_argument("--judge-image")
    a = ap.parse_args()
    if a.worker:
        worker(a.env, a.variants.split(",") if a.variants else VARIANTS)
    elif a.v1:
        host_v1(a.writer_image, a.judge_image, a.out if a.out != "runs/docx-quality/v0" else "runs/docx-quality/v1/renders", a.repo)
    elif a.sheets:
        sheets()
    else:
        host(a.image, a.out, a.repo)

"""Verify the Linux privilege drop in the same interpreter that parses the original."""

import hashlib
import os
from pathlib import Path
import runpy
import stat
import sys


def main():
    uid = 10001
    status = {}
    for line in Path("/proc/self/status").read_text().splitlines():
        name, _, value = line.partition(":")
        status[name] = value.strip()
    if (os.getresuid() != (uid,) * 3 or os.getresgid() != (uid,) * 3 or os.getgroups()
            or status.get("NoNewPrivs") != "1"
            or any(int(status.get("Cap" + name, "1"), 16)
                   for name in ("Inh", "Prm", "Eff", "Bnd", "Amb"))):
        sys.exit("reader process privilege verification failed")

    base = Path(__file__).parent
    inputs = base / "inputs"
    parser = base / "read-original.py"
    directory = inputs.lstat()
    if (directory.st_uid != 0 or directory.st_gid != 0 or directory.st_mode != (stat.S_IFDIR | 0o755)
            or not os.access(inputs, os.R_OK | os.X_OK) or os.access(inputs, os.W_OK)):
        sys.exit("reader input directory protection failed")

    if sys.argv[1:] == ["--probe"]:
        import docx
        import openpyxl
        import pdfplumber

        if not openpyxl.DEFUSEDXML:
            sys.exit("reader XML hardening is unavailable")
        for path in (parser, Path(__file__), base / "reader-requirements.txt", base / "reader-system.txt"):
            print(hashlib.sha256(path.read_bytes()).hexdigest())
        return

    original = Path(sys.argv[2])
    if original.parent != inputs:
        sys.exit("reader original is outside the input directory")
    metadata = original.lstat()
    if (metadata.st_uid != 0 or metadata.st_gid != 0 or metadata.st_mode != (stat.S_IFREG | 0o444)
            or not os.access(original, os.R_OK) or os.access(original, os.W_OK)):
        sys.exit("reader original protection failed")
    sys.argv[0] = str(parser)
    runpy.run_path(str(parser), run_name="__main__")


if __name__ == "__main__":
    main()

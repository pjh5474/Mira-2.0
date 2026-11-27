// The Python interpreter the local tests need, found the same way on every platform. Requirement: a real Python 3 on PATH (or named by MIRA_PYTHON) that can run
// `-c`; only the standard library is used (zipfile, xml.etree, hashlib). Verified with Python 3.11.9 on Windows 11 and with the container image's python3.
// Why a search: on Windows `python3` is often the Microsoft Store launcher stub (it prints "Python" or opens the Store and runs nothing), while `python` or `py -3`
// is the real interpreter; on Debian/Ubuntu only `python3` exists. A missing interpreter is an ERROR, never a skipped test.
import { spawnSync } from "node:child_process";

let found;
export function findPython() {
  if (found) return found;
  const candidates = [];
  if (process.env.MIRA_PYTHON) candidates.push([process.env.MIRA_PYTHON]);
  candidates.push(["python3"], ["python"], ["py", "-3"]);
  for (const [cmd, ...pre] of candidates) {
    const r = spawnSync(cmd, [...pre, "-c", "import sys; print('%d.%d.%d' % sys.version_info[:3])"], { encoding: "utf8", timeout: 20000 });
    if (r.status === 0 && /^3\.\d+\.\d+\s*$/.test(r.stdout ?? "")) return (found = { cmd, pre, version: r.stdout.trim() });
  }
  throw new Error("No working Python 3 interpreter found (tried MIRA_PYTHON, python3, python, py -3). Install Python 3 (standard library only is needed) or set MIRA_PYTHON to its path. On Windows, 'python3' is frequently the Microsoft Store stub, which is not a Python.");
}
/** spawnSync with the found interpreter: runPython([script, ...args], options). */
export function runPython(args, options = {}) {
  const { cmd, pre } = findPython();
  return spawnSync(cmd, [...pre, ...args], options);
}

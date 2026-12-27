"""Append a file-level change log for the Git working tree (Python 3)."""
import argparse
import hashlib
import json
import subprocess
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LOG = ROOT / "CHANGELOG.log"
STATE = ROOT / ".local/change-index.json"

def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("summary")
    message = parser.parse_args().summary.strip().replace("\n", " ")
    if not message:
        parser.error("Provide a change summary")
    paths = subprocess.check_output(["git", "ls-files", "-co", "--exclude-standard", "-z"], cwd=ROOT)
    current = {}
    for name in sorted(set(paths.decode().split("\0")) - {"", "CHANGELOG.log"}):
        p = ROOT / name
        if p.is_file():
            current[name] = hashlib.sha256(p.read_bytes()).hexdigest()
    old = json.loads(STATE.read_text(encoding="utf-8")) if STATE.exists() else {}
    changes = []
    for name in sorted(set(old) | set(current)):
        if current.get(name) != old.get(name):
            status = "A" if name not in old else "D" if name not in current else "M"
            changes.append(status + "  " + name)
    if not changes:
        print("No source file changes.")
        return
    with LOG.open("a", encoding="utf-8") as log:
        stamp = datetime.now(timezone.utc).isoformat(timespec="seconds")
        log.write(f"{stamp}  {message}\n" + "\n".join(changes) + "\n\n")
    STATE.parent.mkdir(exist_ok=True)
    temp = STATE.with_suffix(".tmp")
    temp.write_text(json.dumps(current, indent=2) + "\n", encoding="utf-8")
    temp.replace(STATE)
    print(f"Logged {len(changes)} file changes.")

if __name__ == "__main__":
    main()


"""Post-commit ledger; preserve Git's index and append one entry per new commit."""
import datetime as dt
import subprocess
from pathlib import Path
root = Path(__file__).resolve().parents[1]
def git(*args):
    return subprocess.check_output(["git",*args],cwd=root).decode("utf-8")
sha = git("rev-parse","HEAD").strip()
log = root/"CHANGELOG.log"
marker = "Git commit " + sha
existing = log.read_text(encoding="utf-8") if log.exists() else ""
if marker not in existing:
    changes = git("-c","core.quotepath=false","diff-tree","--no-commit-id","--root","-r","--name-status","-M","HEAD").splitlines()
    changes = [line for line in changes if line.split("\t")[-1] not in {"CHANGELOG.log"}]
    if changes:
        with log.open("a",encoding="utf-8") as f:
            f.write(f"{dt.datetime.now(dt.timezone.utc).isoformat(timespec='seconds')}  {marker}\n")
            f.write(git("log","-1","--format=%s").strip()+"\n"+"\n".join(changes)+"\n\n")


#!/usr/bin/env python3
"""Check tracked and new files for private files and credentials without printing values."""
import re
import subprocess
from pathlib import Path

root = Path(__file__).resolve().parent.parent

PRIVATE_EXTENSIONS = {".key", ".pem", ".p12", ".pfx", ".db", ".sqlite", ".sqlite3"}
SECRET_PATTERNS = [
    rb"-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----",
    rb"GOCSPX-[A-Za-z0-9_-]{20,}", rb"(?:ghp_|github_pat_)[A-Za-z0-9_]{30,}",
    rb"AIza[0-9A-Za-z_-]{35}", rb"postgres(?:ql)?://[^\s/:]+:[^\s@<>]+@",
    rb"(?:sb_secret_|sk_live_|rk_live_)[A-Za-z0-9_-]{16,}",
    rb"sk-(?:ant-|proj-)?[A-Za-z0-9_-]{32,}", rb"phx_[A-Za-z0-9]{30,}",
]
# Placeholders in docs and examples, such as postgresql://user:password@host.
ALLOWED = [rb"postgres(?:ql)?://(?:postgres|user|USER|postgres\.<ref>):(?:postgres|password|PASSWORD|<password>|\[YOUR-PASSWORD\])@"]


def local_secrets():
    """Values from this machine's private settings, so none of them is committed."""
    values = []
    for file in [root / ".env.local", root / ".dev.vars", root / "marketing/.env", root / "marketing/.env.local"]:
        if not file.exists():
            continue
        for line in file.read_text().splitlines():
            match = re.match(r"\s*(?:export\s+)?([A-Z_0-9]+)\s*=\s*(.*?)\s*$", line)
            if not match:
                continue
            key, value = match.groups()
            value = value.strip("\"'")
            if len(value) >= 12 and re.search(r"SECRET|TOKEN|PASSWORD|KEY|DATABASE_URL|DIRECT_URL|CLIENT_ID", key):
                values.append(value.encode())
    return values


def suspicious(data, secrets):
    for pattern in SECRET_PATTERNS:
        for match in re.finditer(pattern, data):
            if not any(re.match(allowed, data[match.start():]) for allowed in ALLOWED):
                return True
    return any(value in data for value in secrets)


files = subprocess.check_output(["git", "ls-files", "--cached", "--others", "--exclude-standard", "-z"], cwd=root).decode().split("\0")
secrets = local_secrets()
issues = set()
for name in sorted(set(filter(None, files))):
    path = root / name
    if not path.exists():
        continue
    parts = Path(name).parts
    if (any(part.startswith(".env") and part != ".env.example" for part in parts) or ".dev.vars" in parts
            or ".vercel" in parts or path.suffix.lower() in PRIVATE_EXTENSIONS or path.is_symlink()):
        issues.add(name)
        continue
    if name.endswith("pnpm-lock.yaml"):
        continue
    if suspicious(path.read_bytes(), secrets):
        issues.add(name)

if issues:
    raise SystemExit("Private files or possible secrets found. Values were withheld:\n" + "\n".join(sorted(issues)))
print("Secret checks passed: no private files or detected credentials in tracked or new files.")

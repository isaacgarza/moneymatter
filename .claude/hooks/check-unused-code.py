#!/usr/bin/env python3
"""Stop hook: runs knip to detect unused code after Claude finishes responding.
If unused exports/files are found, blocks Claude from stopping and asks it to clean up.

Skipped while a background Workflow/Agent is running: the tree is mid-edit,
and findings would be noise the agent can't act on yet.

Skipped when the working tree is byte-identical to the last run that passed, so
turns that change no code (questions, reviews) don't pay for a knip run."""

import hashlib
import json
import os
import subprocess
import sys

sys.path.insert(0, os.path.join(os.path.dirname(os.path.abspath(__file__)), "lib"))
from background_work import has_running_background_work

project_dir = os.environ.get("CLAUDE_PROJECT_DIR", "")
if not project_dir:
    exit(0)

try:
    payload = json.load(sys.stdin)
except (json.JSONDecodeError, ValueError):
    payload = {}

if has_running_background_work(payload.get("transcript_path")):
    exit(0)


def git_output(*args):
    return subprocess.run(
        ["git", "-C", project_dir, *args], capture_output=True
    ).stdout


def read_bytes(path):
    try:
        with open(path, "rb") as handle:
            return handle.read()
    except OSError:
        return b""


def tree_fingerprint():
    """Hash of HEAD, tracked changes and untracked file contents. None if git fails."""
    head = subprocess.run(
        ["git", "-C", project_dir, "rev-parse", "HEAD"], capture_output=True
    )
    if head.returncode != 0:
        return None
    digest = hashlib.sha256()
    digest.update(head.stdout)
    digest.update(git_output("diff", "HEAD"))
    untracked = git_output("ls-files", "-o", "--exclude-standard", "-z")
    for name in sorted(filter(None, untracked.split(b"\0"))):
        digest.update(name)
        digest.update(read_bytes(os.path.join(project_dir, os.fsdecode(name))))
    return digest.hexdigest()


# Per-worktree stamp inside the git dir, so it is never tracked or shared.
git_dir = os.fsdecode(git_output("rev-parse", "--absolute-git-dir").strip())
stamp_path = os.path.join(git_dir, "knip-last-pass") if git_dir else None
fingerprint = tree_fingerprint() if stamp_path else None

if fingerprint and read_bytes(stamp_path).decode().strip() == fingerprint:
    exit(0)

result = subprocess.run(
    ["npm", "run", "knip"],
    cwd=project_dir,
    capture_output=True,
    text=True,
)

if result.returncode == 0 and fingerprint:
    with open(stamp_path, "w") as handle:
        handle.write(fingerprint)

if result.returncode != 0:
    output = result.stdout + result.stderr
    print(json.dumps({
        "decision": "block",
        "reason": f"knip found unused code. Please clean it up (remove unused exports, files, dependencies, etc.):\n\n{output}",
    }))

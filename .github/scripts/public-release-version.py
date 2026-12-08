"""Stable public release versions used by the pull request and publish jobs."""
import json
import re
import subprocess
import sys
from pathlib import Path


def version(value):
    if not re.fullmatch(r"(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)\.(0|[1-9][0-9]*)", value):
        raise SystemExit(f"Expected a stable major.minor.patch version, got {value!r}")
    return tuple(map(int, value.split(".")))


def main():
    mode, reference = sys.argv[1:]
    current = version(json.loads(Path("package.json").read_text())["version"])
    if mode == "publish":
        print("true" if current > version(reference) else "false")
        return
    if mode != "check":
        raise SystemExit("Use check <base commit> or publish <npm latest version>")
    base = json.loads(subprocess.check_output(["git", "show", f"{reference}:package.json"]))
    paths = ["package.json", *base["files"], *json.loads(Path("package.json").read_text())["files"]]
    diff = subprocess.run(["git", "diff", "--quiet", reference, "HEAD", "--", *paths])
    if diff.returncode not in (0, 1):
        raise SystemExit(diff.returncode)
    if diff.returncode and current <= version(base["version"]):
        raise SystemExit("Package inputs changed. Increase the public version in package.json.")


if __name__ == "__main__":
    main()

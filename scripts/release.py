#!/usr/bin/env python3
"""Scan a checkout and its Git objects before creating the Chrome extension ZIP."""

import argparse
import bz2
import gzip
import io
import json
import lzma
import os
from pathlib import Path, PurePosixPath
import re
import subprocess
import sys
import tarfile
import tempfile
import zipfile


ROOT = Path(__file__).resolve().parents[1]
MAX_BYTES = 128 * 1024 * 1024
RULES = {
    "API token": re.compile(
        rb"\b(?:sk-(?:proj-|ant-)?[A-Za-z0-9_-]{16,}|"
        rb"(?:gh[pousr]_|github_pat_)[A-Za-z0-9_]{20,}|"
        rb"AIza[A-Za-z0-9_-]{35}|(?:AKIA|ASIA)[A-Z0-9]{16})\b"
    ),
    "literal credential": re.compile(
        rb"""(?im)\b(?:[\w.-]*(?:api[_-]?key|access[_-]?token|client[_-]?secret)|authorization|"""
        rb"""password|cookie)[\x22']?\s*[:=]\s*[\x22']"""
        rb"""(?:Bearer\s+)?[A-Za-z0-9_./+~=-]{8,}[\x22']|"""
        rb"""^\s*(?:export\s+)?[\w.-]*(?:api[_-]?key|access[_-]?token|client[_-]?secret)"""
        rb"""\s*=\s*[A-Za-z0-9_./+~=-]{8,}\s*$"""
    ),
    "authentication header": re.compile(
        rb"(?i)\b(?:authorization\s*:\s*(?:basic|bearer)|bearer)\s+[A-Za-z0-9_./+~=-]{8,}"
    ),
    "credential in URL": re.compile(rb"(?i)https?://[^\s/:@]+:[^\s/@]+@"),
    "private key": re.compile(rb"-----BEGIN (?:[A-Z0-9]+ )*PRIVATE KEY(?: BLOCK)?-----"),
}
PRIVATE_NAMES = {".netrc", ".npmrc", ".pypirc", ".git-credentials", "id_ed25519", "id_rsa", "credentials.json"}
PRIVATE_SUFFIXES = {".pem", ".key", ".p12", ".pfx", ".jks", ".crx", ".log", ".har"}
UNSUPPORTED_ARCHIVES = {".7z", ".rar", ".dmg", ".cab", ".zst", ".iso"}
PACKAGE_ROOTS = ("manifest.json", "src", "icons", "_locales")


class Scanner:
    def __init__(self):
        self.findings = set()

    def report(self, location, rule):
        # Redact even names, including credentials embedded in enclosing archive paths.
        label = os.fsencode(location)
        for pattern in RULES.values():
            label = pattern.sub(b"[redacted]", label)
        self.findings.add((os.fsdecode(label), rule))

    def name(self, location):
        name = PurePosixPath(location).name.lower()
        suffix = PurePosixPath(name).suffix
        if (
            name == ".env"
            or name.startswith((".env.", ".env-"))
            or name.endswith(".env")
            or name in PRIVATE_NAMES
            or suffix in PRIVATE_SUFFIXES
        ):
            self.report(location, "private configuration, key material, or captured logs")
        if suffix in UNSUPPORTED_ARCHIVES:
            self.report(location, "unsupported archive format")

    def data(self, location, data, depth=0, remaining=None):
        if len(data) > MAX_BYTES or depth > 5:
            self.report(location, "file or archive exceeds scan limits")
            return
        for rule, pattern in RULES.items():
            if pattern.search(data):
                self.report(location, rule)
        # UTF-16 configuration files are also readable as plain text.
        if data.startswith((b"\xff\xfe", b"\xfe\xff")):
            self.data(location, data.decode("utf-16", "replace").encode(), depth + 1, remaining)
            return

        source = io.BytesIO(data)
        if remaining is None:
            remaining = [MAX_BYTES]
        try:
            if zipfile.is_zipfile(source):
                with zipfile.ZipFile(source) as archive:
                    self.data(location + "!/[ZIP comment]", archive.comment, depth + 1, remaining)
                    for entry in archive.infolist():
                        if entry.is_dir():
                            self.name(f"{location}!/{entry.filename}")
                        else:
                            with archive.open(entry) as member:
                                self.member(
                                    location, entry.filename, member, entry.file_size,
                                    depth, remaining
                                )
            elif data.startswith(b"\x1f\x8b"):
                with gzip.GzipFile(fileobj=source) as member:
                    self.member(location, "gzip-content", member, None, depth, remaining)
            elif data.startswith(b"BZh"):
                with bz2.BZ2File(source) as member:
                    self.member(location, "bzip-content", member, None, depth, remaining)
            elif data.startswith(b"\xfd7zXZ\x00"):
                with lzma.LZMAFile(source) as member:
                    self.member(location, "xz-content", member, None, depth, remaining)
            elif data[257:262] == b"ustar" or location.endswith(".tar"):
                with tarfile.open(fileobj=source, mode="r:") as archive:
                    for entry in archive:
                        if entry.isfile():
                            with archive.extractfile(entry) as member:
                                self.member(location, entry.name, member, entry.size, depth, remaining)
                        elif not entry.isdir():
                            self.report(location, "unsupported TAR entry")
            elif data.startswith((b"7z\xbc\xaf\x27\x1c", b"Rar!", b"Cr24")):
                self.report(location, "unsupported archive format")
            elif PurePosixPath(location).suffix.lower() in {".zip", ".gz", ".xz", ".bz2", ".tgz", ".jar"}:
                self.report(location, "invalid or unsupported archive")
        except (OSError, RuntimeError, ValueError, EOFError, tarfile.TarError, zipfile.BadZipFile):
            self.report(location, "archive could not be inspected")

    def member(self, archive, name, member, size, depth, remaining):
        location = f"{archive}!/{name}"
        self.name(location)
        for rule, pattern in RULES.items():
            if pattern.search(os.fsencode(name)):
                self.report(location, rule)
        if depth >= 5 or (size is not None and size > remaining[0]):
            self.report(location, "archive exceeds scan limits")
            return
        data = member.read(remaining[0] + 1)
        remaining[0] -= len(data)
        if remaining[0] < 0:
            self.report(location, "archive exceeds scan limits")
            return
        self.data(location, data, depth + 1, remaining)

    def file(self, path, location):
        self.name(location)
        for rule, pattern in RULES.items():
            if pattern.search(os.fsencode(location)):
                self.report(location, rule)
        if path.is_symlink() or not path.is_file():
            self.report(location, "symbolic link or unsupported file type")
            return
        try:
            with path.open("rb") as stream:
                self.data(location, stream.read(MAX_BYTES + 1))
        except OSError:
            self.report(location, "file could not be inspected")

    def tree(self, directory):
        for current, dirs, files in os.walk(directory, onerror=lambda error: self.report(
            os.path.relpath(error.filename, directory), "directory could not be inspected"
        )):
            base = Path(current)
            for name in dirs.copy():
                path = base / name
                if name == ".git" and base == directory:
                    dirs.remove(name)
                    continue
                location = str(path.relative_to(directory))
                self.name(location)
                if path.is_symlink():
                    dirs.remove(name)
                    self.report(location, "symbolic link")
            for name in files:
                path = base / name
                self.file(path, str(path.relative_to(directory)))

    def git(self):
        def git(*args):
            return subprocess.check_output(
                ["git", "--no-replace-objects", *args], cwd=ROOT, stderr=subprocess.DEVNULL
            )

        if Path(os.fsdecode(git("rev-parse", "--show-toplevel").rstrip())).resolve() != ROOT:
            raise ValueError("checkout root mismatch")
        if git("rev-parse", "--is-shallow-repository").strip() != b"false":
            raise ValueError("shallow history")
        # A newly initialized repository can have objects before its first commit.
        # Scan the object database and metadata regardless of whether HEAD resolves.
        git("fsck", "--full", "--no-dangling")
        paths = {}
        commits = []
        with subprocess.Popen(
            ["git", "--no-replace-objects", "cat-file", "--batch-all-objects", "--batch"],
            cwd=ROOT,
            stdout=subprocess.PIPE,
            stderr=subprocess.DEVNULL,
        ) as process:
            try:
                while header := process.stdout.readline():
                    object_id, kind, length = header.split()
                    size = int(length)
                    object_id = object_id.decode("ascii")
                    label = f"Git {kind.decode('ascii')} {object_id}"
                    if kind == b"commit":
                        commits.append(object_id)
                    if size > MAX_BYTES:
                        self.report(label, "Git object exceeds scan limits")
                        process.kill()
                        return
                    data = process.stdout.read(size)
                    if len(data) != size or process.stdout.read(1) != b"\n":
                        raise ValueError("incomplete Git object")
                    if kind == b"blob":
                        blob = Scanner()
                        blob.data(label, data)
                        if blob.findings:
                            paths[object_id] = {
                                (name[len(label):], rule) for name, rule in blob.findings
                            }
                            self.findings.update(blob.findings)
                    elif kind in (b"commit", b"tag", b"tree"):
                        self.data(label, data)
            finally:
                if process.poll() is None and sys.exc_info()[0]:
                    process.kill()
            if process.wait():
                raise ValueError("incomplete Git object scan")

        for commit in commits:
            for entry in git("ls-tree", "-rz", "--full-tree", commit).split(b"\0"):
                if not entry:
                    continue
                metadata, filename = entry.split(b"\t", 1)
                mode, kind, object_id = metadata.split()
                location = f"Git {commit}:{os.fsdecode(filename)}"
                self.name(location)
                for rule, pattern in RULES.items():
                    if pattern.search(filename):
                        self.report(location, rule)
                if kind == b"blob":
                    for suffix, rule in paths.get(object_id.decode("ascii"), ()):
                        self.report(location + suffix, rule)
                if mode == b"160000":
                    self.report(location, "submodule history must be inspected separately")
        # Inspect Git metadata without reading compressed objects or the binary index as raw files.
        git_dir = Path(os.fsdecode(git("rev-parse", "--absolute-git-dir").rstrip()))
        common = Path(os.fsdecode(git("rev-parse", "--path-format=absolute", "--git-common-dir").rstrip()))
        for directory in {git_dir, common}:
            for path in directory.iterdir():
                if path.name in {"objects", "index", "sharedindex", "worktrees"} or path.name.startswith("sharedindex."):
                    continue
                if path.is_symlink():
                    self.report(f"Git metadata/{path.name}", "symbolic link")
                elif path.is_file():
                    self.file(path, f"Git metadata/{path.name}")
                elif path.is_dir():
                    for entry in path.rglob("*"):
                        location = f"Git metadata/{entry.relative_to(directory)}"
                        if entry.is_symlink():
                            self.report(location, "symbolic link")
                        elif entry.is_file():
                            self.file(entry, location)


def build_zip(output, scanner):
    if output.exists() or output.suffix != ".zip":
        raise ValueError("output must be a new .zip file")
    manifest = json.loads((ROOT / "manifest.json").read_text())
    if manifest["manifest_version"] != 3:
        raise ValueError("invalid manifest")
    with tempfile.TemporaryDirectory(prefix="ytt-release-", dir=output.parent) as temp:
        candidate = Path(temp) / "extension.zip"
        with zipfile.ZipFile(candidate, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            for name in PACKAGE_ROOTS:
                root = ROOT / name
                entries = sorted(root.rglob("*")) if root.is_dir() else [root]
                for path in entries:
                    if path.is_file() and not any(part.startswith(".") for part in path.relative_to(ROOT).parts):
                        archive.write(path, path.relative_to(ROOT).as_posix())
        scanner.file(candidate, "release.zip")
        if not scanner.findings:
            # Atomic publication without overwriting a concurrent output.
            os.link(candidate, output)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    actions = parser.add_mutually_exclusive_group(required=True)
    actions.add_argument("--files", action="store_true", help="scan files only")
    actions.add_argument("--archive", type=Path, help="verify a release ZIP independently")
    actions.add_argument("--output", type=Path, help="scan files and Git history, then build a release")
    args = parser.parse_args()
    scanner = Scanner()
    try:
        if args.archive:
            scanner.file(args.archive, args.archive.name)
            if not zipfile.is_zipfile(args.archive):
                scanner.report(args.archive.name, "expected a ZIP archive")
        else:
            scanner.tree(ROOT)
            if args.output:
                try:
                    scanner.git()
                except (OSError, ValueError, subprocess.SubprocessError):
                    scanner.report("Git history", "an independent, complete local Git repository is required for packaging")
                if not scanner.findings:
                    build_zip(args.output.resolve(), scanner)
    except (OSError, ValueError, RuntimeError, subprocess.SubprocessError):
        scanner.report("checkout or release output", "scan or packaging could not finish")
    for location, rule in sorted(scanner.findings):
        print(f"{location!r} — {rule}", file=sys.stderr)
    if scanner.findings:
        return 1
    print("Release packaged and verified." if args.output else "Security scan passed.")
    return 0


if __name__ == "__main__":
    sys.exit(main())

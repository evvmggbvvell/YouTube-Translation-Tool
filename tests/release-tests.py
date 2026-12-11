"""Test the release archive and the scanner's exact false-positive handling."""

import contextlib
import hashlib
import io
import json
from pathlib import Path
import sys
import tempfile
import unittest
import zipfile

sys.dont_write_bytecode = True
sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
import release


class ReleaseTests(unittest.TestCase):
    def test_scans_other_literals_alongside_known_fixtures(self):
        scanner = release.Scanner()
        scanner.data("fixture.js", b'const data = { apiKey: "fixture-key" };')
        self.assertFalse(scanner.findings)
        scanner.data("fixture.js", b'const data = { apiKey: "fixture-key", pass' + b'word: "neverPublishThis42" };')
        self.assertEqual(scanner.findings, {("fixture.js", "literal credential")})

    def test_scans_nested_archive_even_when_a_fixture_is_present(self):
        source = io.BytesIO()
        with zipfile.ZipFile(source, "w", compression=zipfile.ZIP_DEFLATED) as archive:
            archive.writestr("normal.js", b'const data = { apiKey: "fixture-key" };')
            archive.writestr("private.js", b'const data = { client' + b'Secret: "anotherImaginarySecret42" };')
        scanner = release.Scanner()
        scanner.data("package.zip", source.getvalue())
        self.assertEqual(scanner.findings, {("package.zip!/private.js", "literal credential")})

    def test_version_and_mismatched_tag(self):
        for invalid in [None, "01.1", "0.0", "1.65536", "1.2.3.4.5", "1.2-rc", "2\n"]:
            self.assertFalse(release.valid_version(invalid))
        for valid in ["1", "0.1", "65535.0.0.1", "1.1.10"]:
            self.assertTrue(release.valid_version(valid))
        with self.assertRaisesRegex(ValueError, "tag must be exactly v1.2"):
            release.verify_tag("v1.3", "1.2", [])

    def test_deterministic_and_store_packages(self):
        version = json.loads((release.ROOT / "manifest.json").read_text())["version"]
        with contextlib.ExitStack() as stack:
            built = []
            for channel in ["github", "github", "store"]:
                temp = Path(stack.enter_context(tempfile.TemporaryDirectory()))
                prefix = "through-v" if channel == "github" else "through-store-v"
                output = temp / (prefix + version + ".zip")
                scanner = release.Scanner()
                release.build_zip(output, scanner, channel, None, True)
                self.assertFalse(scanner.findings)
                digest = hashlib.sha256(output.read_bytes()).hexdigest()
                self.assertEqual((temp / "SHA256SUMS.txt").read_text().split()[0], digest)
                self.assertEqual((temp / "RELEASE_NOTES.md").read_text(), release.release_notes())
                with zipfile.ZipFile(output) as archive:
                    names = archive.namelist()
                    self.assertEqual(names[0], "manifest.json")
                    self.assertIn("LICENSE", names)
                    self.assertFalse(any(name.startswith((".git", "tests/", "docs/", "Manrope/")) for name in names))
                    self.assertTrue(any(name.startswith("_locales/en/") for name in names))
                    manifest = json.loads(archive.read("manifest.json"))
                    config = archive.read(release.CONFIG_PATH)
                    self.assertEqual(manifest["version"], version)
                    for permission in ["alarms", "downloads"]:
                        self.assertEqual(permission in manifest["permissions"], channel == "github")
                    self.assertEqual("https://api.github.com/*" in manifest["host_permissions"], channel == "github")
                    self.assertIn(f'const channel = "{channel}";'.encode(), config)
                    self.assertIsNone(archive.testzip())
                built.append(digest)
            self.assertEqual(built[0], built[1])
            self.assertNotEqual(built[0], built[2])


if __name__ == "__main__":
    unittest.main()

"""Regression checks for the offline build, with no Vite output required."""
import unittest
from pathlib import Path
from tempfile import TemporaryDirectory

from scripts.package_xhs import ROOT, archive, validate


class PackageChecks(unittest.TestCase):
    def setUp(self):
        temp = TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        self.directory = Path(temp.name)
        self.html = self.directory / "index.html"
        self.html.write_bytes((ROOT / "src/xhs/index.html").read_bytes())
        self.js = self.directory / "game.js"
        self.js.write_text("/* The MIT License, three.js authors */")
        self.css = self.directory / "game.css"
        self.css.write_text("body{}")

    def test_reproducible(self):
        files = validate(self.directory)
        self.assertEqual(archive(files), archive(files))

    def test_unsupported_content(self):
        for path, snippet in [
            (self.html, '<script>run()</script>'),
            (self.html, '<button onclick="run()">'),
            (self.html, '<meta http-equiv="refresh">'),
            (self.html, '<img src="https://example.org/img.png">'),
            (self.css, '@import "other.css"'),
            (self.js, 'fetch("file")'),
            (self.js, 'navigator.clipboard.readText()'),
            (self.js, 'localStorage.clear()'),
            (self.js, 'array.flat()'),
            (self.js, 'data:;base64,' + "A" * 1400000),
        ]:
            with self.subTest(file=path.name, sample=snippet[:40]):
                original = path.read_bytes()
                path.write_bytes(original + snippet.encode())
                with self.assertRaises(ValueError):
                    validate(self.directory)
                path.write_bytes(original)

    def test_entry_and_paths(self):
        html = self.html.read_bytes()
        for before, after in [
            (b"defer src", b'type="module" src'),
            (b"./game.js", b"../game.js"),
            (b"./game.css", b"/game.css"),
        ]:
            with self.subTest(value=after):
                self.html.write_bytes(html.replace(before, after))
                with self.assertRaises(ValueError):
                    validate(self.directory)

    def test_missing_and_extra_files(self):
        extra = self.directory / "game.js.map"
        extra.touch()
        with self.assertRaises(ValueError):
            validate(self.directory)
        extra.unlink()
        self.css.unlink()
        with self.assertRaises(ValueError):
            validate(self.directory)

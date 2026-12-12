"""Check the three-file Covelet mini tool and produce a reproducible ZIP."""
import argparse
import hashlib
import io
import re
import zipfile
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
FILES = ("index.html", "game.js", "game.css")
MIB = 1024 * 1024


def require(ok, message):
    if not ok:
        raise ValueError(message)


class Entry(HTMLParser):
    def __init__(self):
        super().__init__()
        self.in_script = False
        self.scripts = []
        self.links = []
        self.viewport = ""
        self.ids = set()

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        self.ids.add(a.get("id"))
        require(tag not in ("iframe", "object", "base", "embed", "form", "a"), f"Unexpected <{tag}>")
        require("http-equiv" not in a and "srcset" not in a, f"Unexpected directive on <{tag}>")
        require(not any(k.startswith("on") or k == "download" for k in a), f"Unsafe attributes on <{tag}>")
        if tag == "script":
            self.in_script = True
            self.scripts.append(a)
        if tag == "link":
            self.links.append(a)
        if tag == "meta" and a.get("name") == "viewport":
            self.viewport = a.get("content", "")
        for key in ("href", "src", "xlink:href"):
            if key in a:
                require((tag, key, a[key]) in (("script", "src", "./game.js"), ("link", "href", "./game.css")),
                        f"Unexpected resource {a[key]}")

    def handle_data(self, data):
        require(not self.in_script or not data.strip(), "Inline script")

    def handle_endtag(self, tag):
        if tag == "script":
            self.in_script = False


def validate(folder):
    require(not folder.is_symlink() and folder.is_dir(), "Run npm run build:xhs first")
    require(sorted(p.name for p in folder.iterdir()) == sorted(FILES), f"Expected only {FILES} in {folder}")
    files = {}
    for name in FILES:
        path = folder / name
        require(not path.is_symlink() and path.is_file(), f"Unsafe path: {name}")
        content = path.read_bytes()
        require(content.strip(), f"Empty file: {name}")
        if len(content) > 2 * MIB:
            print(f"WARN: {name} exceeds 2 MiB")
        files[name] = content
    entry = Entry()
    html = files["index.html"].decode()
    entry.feed(html)
    entry.close()
    require(not entry.in_script, "Unclosed script")
    require(entry.scripts == [{"defer": None, "src": "./game.js"}], "Expected external classic script with defer")
    require(entry.links == [{"rel": "stylesheet", "href": "./game.css"}], "Unexpected stylesheet")
    viewport = {part.strip() for part in entry.viewport.split(",")}
    require({"width=device-width", "initial-scale=1", "viewport-fit=cover"} <= viewport, "Missing viewport")
    require({"game", "hud", "shore", "retry", "progress", "hint-load"} <= entry.ids, "Missing shell elements")

    js = files["game.js"].decode()
    require("The MIT License" in js and "three.js authors" in js, "Missing Three.js license")
    # Guard against regressions in the emitted bundle, including dependencies.
    for pattern in (
        r"\b(?:fetch|eval|require|WebSocket|Worker|SharedWorker|EventSource|RTCPeerConnection)\s*\(",
        r"\b(?:XMLHttpRequest|WebAssembly|SharedArrayBuffer|localStorage|sessionStorage|indexedDB|caches|serviceWorker)\b",
        r"\b(?:clipboard|execCommand|requestFullscreen|webkitRequestFullscreen|sendBeacon|enumerateDevices|getDisplayMedia)\b",
        r"\bnavigator\.(?:geolocation|bluetooth|usb|hid|serial|getBattery|connection|credentials|locks|storage)\b",
        r"\b(?:Accelerometer|Gyroscope|Magnetometer|DeviceMotionEvent|DeviceOrientationEvent|devicemotion|deviceorientation)\b",
        r"\bnew\s+Function\b|\.download\s*=|window\.(?:open|prompt)\(|location\.(?:href\s*=|assign\()|document\.cookie\b",
        r"\b(?:import|export)\b|\?\?|\?\.(?!\d)|\.(?:flat|flatMap|replaceAll|fromEntries)\(|\bcatch\s*\{",
    ):
        match = re.search(pattern, js)
        require(not match, f"Unsupported JS: {match and match.group()}")
    for source in (html, files["game.css"].decode()):
        require(not re.search(r"@import\b|url\s*\(", source, re.I), "Unexpected CSS resource")
    for name, content in files.items():
        for item in re.finditer(rb"base64,([a-zA-Z0-9+/]+={0,2})", content):
            encoded = item.group(1).rstrip(b"=")
            size = len(encoded) * 3 // 4
            require(size <= MIB, f"Large base64 resource in {name}")
            if size > 100 * 1024:
                print(f"WARN: embedded resource exceeds 100 KiB in {name}")
    total = sum(map(len, files.values()))
    require(total <= 30 * MIB, "Uncompressed data exceeds 30 MiB")
    if total > 5 * MIB:
        print("WARN: uncompressed text exceeds 5 MiB")
    return files


def archive(files):
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as z:
        for name in FILES:
            info = zipfile.ZipInfo(name)
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            z.writestr(info, files[name], compress_type=zipfile.ZIP_DEFLATED, compresslevel=9)
    with zipfile.ZipFile(buf) as z:
        require(tuple(z.namelist()) == FILES and all(z.read(k) == files[k] for k in FILES), "ZIP mismatch")
    data = buf.getvalue()
    require(len(data) <= 10 * MIB, "ZIP exceeds 10 MiB")
    if len(data) > 2 * MIB:
        print("WARN: ZIP exceeds the 2 MiB target")
    return data


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--check", action="store_true", help="only check the build directory")
    args = parser.parse_args()
    try:
        bundle = validate(ROOT / "dist-xhs")
        print(f"PASS: {len(bundle)} files, {sum(map(len, bundle.values())):,} bytes, offline entry and JS checks")
        if not args.check:
            data = archive(bundle)
            output = ROOT / "Covelet.zip"
            require(not output.is_symlink(), "Unexpected symlink at ZIP path")
            output.write_bytes(data)
            print(f"PASS: {output} ({len(data):,} bytes)\nSHA-256: {hashlib.sha256(data).hexdigest()}")
    except (OSError, ValueError, zipfile.BadZipFile) as err:
        raise SystemExit(f"XHS check failed: {err}")

"""Package a clean Windows browser build. Run at repository root after go build."""
from hashlib import sha256
from pathlib import Path
import posixpath
import re
import struct
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo


def version_from_changelog(text):
    match = re.fullmatch(r"# ((?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*))", text.split("\n", 1)[0])
    if not match or any(int(x) > 65535 for x in match[1].split(".")):
        raise ValueError("Expected # major.minor.patch on the first line of CHANGELOG.md")
    return match[1]


VERSION = version_from_changelog(Path("CHANGELOG.md").read_text(encoding="utf-8"))
ZIP_NAME = f"Handestro-v{VERSION}-Windows-x64.zip"
REPO = "https://github.com/Ulises647/Handestro"
OUTPUT = Path("dist")
DEPS = Path("web/readers/deps")
GUIDES = ("LICENSE", "NOTICE.md", "README.md", "CHANGELOG.md", "CONTRIBUTING.md",
          "SECURITY.md", "docs/TURKCE.md", "docs/preview.png", "docs/signs.png",
          "docs/demo.gif", "docs/USER_GUIDE.md", "docs/BUILDING.md", "docs/SESSION.md",
          "web/readers/README.md", "web/signs/README.md")


def validate_exe(data):
    if data[:2] != b"MZ":
        raise ValueError("Expected a Windows executable")
    pe = struct.unpack_from("<I", data, 60)[0]
    if data[pe:pe + 6] != b"PE\0\0\x64\x86":
        raise ValueError("Expected a Windows x64 executable")
    for text in ("Handestro.exe", VERSION):
        if text.encode("utf-16-le") not in data:
            raise ValueError("Missing version resources. Run node Masaustu/kaynak.mjs before building.")
    for name in ("web/index.html", "web/classic.html", "web/models/hand_landmarker.task",
                 "web/models/pose_landmarker_lite.task", "web/readers/deps/pdf/build/pdf.min.mjs",
                 "web/readers/deps/pdf/build/pdf.worker.min.mjs", "web/readers/deps/pptx/dist/pptx_bg.wasm"):
        payload = Path(name).read_bytes()
        if not payload or payload not in data:
            raise ValueError(f"Missing or outdated embedded file: {name}")


def package_files():
    files = {"Handestro.exe": Path("Handestro.exe").read_bytes()}
    validate_exe(files["Handestro.exe"])
    for name in GUIDES:
        files[name] = Path(name).read_bytes()
    files["BASLA.txt"] = Path("docs/BASLA.txt").read_bytes()
    files["Kamera_Karsilastirma.html"] = Path("tools/Kamera_Karsilastirma.html").read_bytes()
    files["Lisanslar/Sign-icons.txt"] = Path("web/signs/LICENSE").read_bytes()
    for path in [*Path("Lisanslar").rglob("*.txt"), *Path("web/signs").glob("*.svg")]:
        files[path.as_posix()] = path.read_bytes()
    for path in DEPS.rglob("*"):
        if path.is_file() and path.name.lower().startswith("license"):
            files["Lisanslar/readers/" + path.relative_to(DEPS).as_posix()] = path.read_bytes()
    for required in ("MediaPipe-LICENSE.txt", "MediaPipe-NOTICE.txt", "DEGISIKLIK.txt"):
        if not files.get("Lisanslar/" + required):
            raise ValueError(f"Missing MediaPipe notice: {required}")
    for name in ("pdf/LICENSE", "pdf/cmaps/LICENSE", "pdf/standard_fonts/LICENSE_FOXIT",
                 "pdf/iccs/LICENSE", "pdf/wasm/LICENSE_OPENJPEG", "pptx/LICENSE"):
        if "Lisanslar/readers/" + name not in files:
            raise ValueError(f"Missing license: {name}")
    for name in ("BASLA.txt", "README.md", "docs/TURKCE.md", "docs/USER_GUIDE.md", "CHANGELOG.md"):
        if VERSION.encode() not in files[name]:
            raise ValueError(f"Version mismatch in {name}")
    for name in files:
        if name.endswith(".md"):
            files[name] = fix_links(name, files)
    return files


def fix_links(name, files):
    """Keep offline help local and point developer-only files to the release tag."""
    def replace(match):
        url = match[1]
        if url.startswith(("https://", "http://", "#", "mailto:")):
            return match[0]
        path, sep, fragment = url.partition("#")
        target = posixpath.normpath(posixpath.join(posixpath.dirname(name), path))
        if target in files or any(x.startswith(target + "/") for x in files):
            return match[0]
        if not Path(target).exists() or target.startswith("../"):
            raise ValueError(f"Broken documentation link in {name}: {url}")
        kind = "tree" if Path(target).is_dir() else "blob"
        return f"]({REPO}/{kind}/v{VERSION}/{target}{sep}{fragment})"

    return re.sub(r"\]\(([^)\s]+)\)", replace, files[name].decode()).encode()


def build():
    files = package_files()
    files["SHA256SUMS.txt"] = "".join(
        f"{sha256(data).hexdigest()}  {key}\n" for key, data in sorted(files.items())
    ).encode()
    OUTPUT.mkdir(exist_ok=True)
    archive = OUTPUT / ZIP_NAME
    with ZipFile(archive, "w") as out:
        for name, data in sorted(files.items()):
            info = ZipInfo("Handestro/" + name)
            info.create_system = 0
            info.external_attr = 0x20
            out.writestr(info, data, compress_type=ZIP_DEFLATED)
    with ZipFile(archive) as check:
        if check.testzip() is not None or len(check.namelist()) != len(files):
            raise ValueError("Invalid ZIP")
    checksum = f"{sha256(archive.read_bytes()).hexdigest()}  {ZIP_NAME}\n"
    (OUTPUT / "SHA256SUMS.txt").write_bytes(checksum.encode())
    print(f"{len(files)} files packaged. {checksum}", end="")


if __name__ == "__main__":
    import argparse

    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--version", action="version", version=VERSION)
    parser.parse_args()
    build()

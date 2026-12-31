#!/usr/bin/env python3
"""Assemble the macOS app before code signing. Requires only the Python standard library."""

import argparse
from pathlib import Path
import plistlib
import shutil
import struct


HERE = Path(__file__).resolve().parent


def icon():
    """Wrap the project's original PNGs directly in their ICNS representations."""
    data = bytearray()
    for kind, size in [(b"icp4", 16), (b"icp5", 32), (b"ic07", 128), (b"ic09", 512)]:
        image = HERE.parent / "extension" / f"icon-{size}.png"
        png = image.read_bytes()
        if not png.startswith(b"\x89PNG\r\n\x1a\n") or struct.unpack_from(">II", png, 16) != (size, size):
            raise ValueError(f"Unexpected icon dimensions or format in {image}")
        data.extend(struct.pack(">4sI", kind, len(png) + 8))
        data.extend(png)
    return struct.pack(">4sI", b"icns", len(data) + 8) + data


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("executable", type=Path)
    parser.add_argument("output_directory", type=Path)
    args = parser.parse_args()
    if not args.executable.is_file():
        parser.error(f"Missing executable {args.executable}")
    info_path = HERE / "Info.plist"
    info = plistlib.loads(info_path.read_bytes())
    bundle = args.output_directory / (info["CFBundleName"] + ".app")
    contents = bundle / "Contents"
    executable = contents / "MacOS" / info["CFBundleExecutable"]
    resource = contents / "Resources" / info["CFBundleIconFile"]
    icns = icon()
    # A previous bundle may already be signed. Never mix in stale resources.
    bundle.mkdir(parents=True, exist_ok=False)
    executable.parent.mkdir(parents=True)
    resource.parent.mkdir()
    shutil.copyfile(info_path, contents / "Info.plist")
    shutil.copyfile(args.executable, executable)
    executable.chmod(0o755)
    resource.write_bytes(icns)
    print(bundle)


if __name__ == "__main__":
    main()

"""
Keeps the raw match cache small with the file compression built into Windows (NTFS, LZX).

The cache (config.WHOSCORED_CACHE_DIR) holds one JSON file of about 1.3 MB per match and grows every
week. It is needed whenever a metric changes and the tables are rebuilt, so it cannot be deleted, but it
is repetitive text that takes about a tenth of the space compressed. Nothing else has to know: the
files keep their names and Windows unpacks them as they are read, for this app and for soccerdata alike.

Windows does not compress new files by itself with this method, so the weekly update runs this last.
Only folders that hold an uncompressed match are touched.

    python scraping/compress_cache.py            # compress what is not compressed yet
    python scraping/compress_cache.py --undo     # back to plain files (needs the full space again)

Explorer's "Size" still shows the original size; "Size on disk" is the space really used.
"""

import argparse
import os
import subprocess
import sys
from pathlib import Path

REPO_ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(REPO_ROOT))

from core.advanced import config

MIN_BYTES = 8192  # smaller files (a match with no data is 4 bytes) have nothing to save


def size_on_disk(path: str) -> int:
    import ctypes
    from ctypes import wintypes

    fn = ctypes.WinDLL("kernel32", use_last_error=True).GetCompressedFileSizeW
    fn.argtypes, fn.restype = [wintypes.LPCWSTR, ctypes.POINTER(wintypes.DWORD)], wintypes.DWORD
    high = wintypes.DWORD()
    ctypes.set_last_error(0)
    low = fn(path, ctypes.byref(high))
    if low == 0xFFFFFFFF and ctypes.get_last_error():
        raise OSError(ctypes.get_last_error(), "could not read the size on disk", path)
    return low + (high.value << 32)


def measure(folder: Path) -> tuple[int, int, int]:
    """(bytes of content, bytes on disk, files not compressed yet) for the matches in one folder."""
    total = used = plain = 0
    for entry in os.scandir(folder):
        if not entry.name.endswith(".json"):
            continue
        size = entry.stat().st_size
        disk = size_on_disk(entry.path)
        total, used = total + size, used + min(disk, size)
        plain += size >= MIN_BYTES and disk >= size
    return total, used, plain


def _compact(folder: Path, undo: bool = False) -> None:
    r = subprocess.run(
        ["compact", "/u" if undo else "/c", "/i", "/q", "/exe:LZX", f"/s:{folder}"],
        stdin=subprocess.DEVNULL,
        capture_output=True,
        text=True,
        errors="replace",
        creationflags=subprocess.CREATE_NO_WINDOW | subprocess.BELOW_NORMAL_PRIORITY_CLASS,
    )
    if r.returncode != 0:
        raise RuntimeError(f"compact failed on {folder.name}: {(r.stderr or r.stdout).strip()[-200:]}")


def compress(root: str | None = None, log=print, undo: bool = False) -> dict:
    """Compresses every season folder that has uncompressed matches. Returns the totals in bytes."""
    root = Path(root or config.WHOSCORED_CACHE_DIR)
    out = {"files": 0, "content": 0, "before": 0, "after": 0}
    if sys.platform != "win32" or not root.is_dir():
        return out
    for folder in sorted(p for p in root.iterdir() if p.is_dir()):
        total, used, plain = measure(folder)
        after = used
        if plain or (undo and used < total):
            _compact(folder, undo)
            after = measure(folder)[1]
            log(f"{folder.name}: {used / 1e6:,.0f} MB on disk -> {after / 1e6:,.0f} MB")
        out["files"] += 0 if undo else plain
        out["content"] += total
        out["before"] += used
        out["after"] += after
    log(
        f"Match cache: {out['content'] / 1e9:.1f} GB of matches take {out['after'] / 1e9:.2f} GB on disk "
        f"({out['files']} newly compressed, {(out['before'] - out['after']) / 1e9:.2f} GB freed)"
    )
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser(description="Compress the raw match cache in place (Windows only)")
    ap.add_argument("--undo", action="store_true", help="store the files uncompressed again")
    compress(undo=ap.parse_args().undo)

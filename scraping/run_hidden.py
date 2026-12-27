"""
Run a command on a separate, invisible Windows desktop (Windows only).

The scraper needs a real, non-headless Chrome (a headless one gets blocked). Even parked off-screen,
that window gets a taskbar button which flashes when Chrome starts. A process started on its own
desktop has no taskbar, no windows on yours and no way to take focus, so nothing shows at all, while
Chrome still behaves like a normal visible browser.

    py -3 scraping/run_hidden.py -- py -3 scraping/auto_update.py
    py -3 scraping/run_hidden.py --log run.log -- py -3 scraping/scrape_whoscored.py --leagues ENG-Premier League

A scheduled task that runs whether or not anyone is logged on (S4U) has no WinSta0, so a desktop there
cannot be reached and the command would die while loading its DLLs (0xC06D007E, with nothing logged).
Nothing it opens can be seen from such a session anyway, so there the command runs without a new desktop.

The command's output goes to --log (default: scraping/run_hidden.log). Exit code is the command's, and a
non-zero one is written to the log too.
"""

import argparse
import ctypes
import ctypes.wintypes as wt
import os
import subprocess
import sys
import uuid
from datetime import datetime
from pathlib import Path

if sys.platform != "win32":
    sys.exit("Windows only")

user32 = ctypes.WinDLL("user32", use_last_error=True)
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)

GENERIC_ALL = 0x10000000
INFINITE = 0xFFFFFFFF
CREATE_NO_WINDOW = 0x08000000


class STARTUPINFOW(ctypes.Structure):
    _fields_ = [
        ("cb", wt.DWORD),
        ("lpReserved", wt.LPWSTR),
        ("lpDesktop", wt.LPWSTR),
        ("lpTitle", wt.LPWSTR),
        ("dwX", wt.DWORD),
        ("dwY", wt.DWORD),
        ("dwXSize", wt.DWORD),
        ("dwYSize", wt.DWORD),
        ("dwXCountChars", wt.DWORD),
        ("dwYCountChars", wt.DWORD),
        ("dwFillAttribute", wt.DWORD),
        ("dwFlags", wt.DWORD),
        ("wShowWindow", wt.WORD),
        ("cbReserved2", wt.WORD),
        ("lpReserved2", ctypes.c_void_p),
        ("hStdInput", wt.HANDLE),
        ("hStdOutput", wt.HANDLE),
        ("hStdError", wt.HANDLE),
    ]


class PROCESS_INFORMATION(ctypes.Structure):
    _fields_ = [("hProcess", wt.HANDLE), ("hThread", wt.HANDLE), ("dwProcessId", wt.DWORD), ("dwThreadId", wt.DWORD)]


user32.CreateDesktopW.restype = wt.HANDLE
user32.CreateDesktopW.argtypes = [wt.LPCWSTR, wt.LPCWSTR, wt.LPVOID, wt.DWORD, wt.DWORD, wt.LPVOID]
user32.GetProcessWindowStation.restype = wt.HANDLE
user32.GetUserObjectInformationW.argtypes = [wt.HANDLE, ctypes.c_int, wt.LPVOID, wt.DWORD, ctypes.POINTER(wt.DWORD)]
user32.CloseDesktop.argtypes = [wt.HANDLE]
kernel32.CreateProcessW.argtypes = [
    wt.LPCWSTR,
    wt.LPWSTR,
    wt.LPVOID,
    wt.LPVOID,
    wt.BOOL,
    wt.DWORD,
    wt.LPVOID,
    wt.LPCWSTR,
    ctypes.POINTER(STARTUPINFOW),
    ctypes.POINTER(PROCESS_INFORMATION),
]


def has_visible_session() -> bool:
    """True when this process lives in WinSta0, the only window station with a screen."""
    UOI_NAME = 2
    name, needed = ctypes.create_unicode_buffer(256), wt.DWORD()
    station = user32.GetProcessWindowStation()
    if not user32.GetUserObjectInformationW(station, UOI_NAME, name, ctypes.sizeof(name), ctypes.byref(needed)):
        return False
    return name.value.lower() == "winsta0"


def run_on_hidden_desktop(command: list[str], log_path: Path, cwd: Path) -> int:
    name = desktop = None
    if has_visible_session():
        name = f"footiq_{uuid.uuid4().hex[:8]}"
        desktop = user32.CreateDesktopW(name, None, None, 0, GENERIC_ALL, None)
        if not desktop:
            raise OSError(f"could not create a desktop: error {ctypes.get_last_error()}")
    try:
        # cmd does the redirection, so the child needs no inherited handles.
        inner = subprocess.list2cmdline(command)
        cmdline = f'cmd.exe /c "{inner} >> "{log_path}" 2>&1"'
        si = STARTUPINFOW()
        si.cb = ctypes.sizeof(si)
        si.lpDesktop = f"WinSta0\\{name}" if name else None  # None: the desktop this process is already on
        pi = PROCESS_INFORMATION()
        buf = ctypes.create_unicode_buffer(cmdline)
        if not kernel32.CreateProcessW(
            None, buf, None, None, False, CREATE_NO_WINDOW, None, str(cwd), ctypes.byref(si), ctypes.byref(pi)
        ):
            raise OSError(f"CreateProcess failed: error {ctypes.get_last_error()}")
        kernel32.WaitForSingleObject(pi.hProcess, INFINITE)
        code = wt.DWORD()
        kernel32.GetExitCodeProcess(pi.hProcess, ctypes.byref(code))
        kernel32.CloseHandle(pi.hProcess)
        kernel32.CloseHandle(pi.hThread)
        return code.value
    finally:
        if desktop:
            user32.CloseDesktop(desktop)


def note(log_path: Path, text: str) -> None:
    with open(log_path, "a", encoding="utf-8") as f:
        f.write(f"[{datetime.now():%Y-%m-%dT%H:%M:%S}] run_hidden: {text}\n")


def main() -> None:
    ap = argparse.ArgumentParser(usage="run_hidden.py [--log FILE] -- COMMAND [ARGS...]")
    ap.add_argument("--log", default=str(Path(__file__).parent / "run_hidden.log"))
    ap.add_argument("command", nargs=argparse.REMAINDER)
    args = ap.parse_args()
    command = [c for c in args.command if c != "--"] if args.command[:1] == ["--"] else args.command
    if not command:
        ap.error("give a command after --")
    log_path = Path(args.log).resolve()
    try:
        code = run_on_hidden_desktop(command, log_path, Path.cwd())
    except OSError as e:  # started by pythonw, so a traceback would go nowhere
        note(log_path, f"could not start the command: {e}")
        sys.exit(1)
    if code:
        note(log_path, f"the command failed with exit code {code} (0x{code:08X})")
    sys.exit(code)


if __name__ == "__main__":
    main()

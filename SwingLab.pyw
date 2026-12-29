"""Start SwingLab on this computer: serve this folder here only (if it isn't already) and open the app window.

SwingLab is a web app, so this program mostly hands out its files. It has one more job: iPhones film in a format (HEVC)
that many PC browsers can't play, so the app sends such a clip here and gets back a copy it can play. The clip never
leaves this computer. Your swings live in the browser (Edge), not in this folder.
"""
import ctypes
import functools
import http.server
import os
import re
import shutil
import subprocess
import sys
import tempfile
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from pathlib import Path

HERE = Path(__file__).resolve().parent
PORT = int(os.environ.get("SWINGLAB_PORT", "5180"))
URL = f"http://localhost:{PORT}/"          # keep one address: the browser keeps swings per address
CONVERTER = HERE / "converter" / "ffmpeg.exe"  # put there by set-up.ps1
# iPhones film in "HDR". Copied as it is, the colours look washed out on a normal screen.
HDR_TO_NORMAL = "zscale=t=linear:npl=203,format=gbrpf32le,zscale=p=bt709,tonemap=hable:desat=0,zscale=t=bt709:m=bt709:r=tv,"


def status():
    """'swinglab' if this program is already running, 'other' if something else has the port, None if it's free."""
    try:
        with urllib.request.urlopen(f"http://127.0.0.1:{PORT}/manifest.webmanifest", timeout=1) as r:
            return "swinglab" if (r.headers["Server"] or "").startswith(Handler.server_version) else "other"
    except urllib.error.HTTPError:
        return "other"
    except OSError:
        return None


def open_window():
    for edge in (r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe", r"C:\Program Files\Microsoft\Edge\Application\msedge.exe"):
        if os.path.exists(edge):
            subprocess.Popen([edge, f"--app={URL}", "--profile-directory=Default", "--window-size=1280,860"])  # Edge keeps data per profile, so always use the same one
            return
    webbrowser.open(URL)


def say(msg):
    ctypes.windll.user32.MessageBoxW(None, msg, "SwingLab", 0x40)


def run_converter(*args):
    return subprocess.run([CONVERTER, "-hide_banner", *args], capture_output=True, creationflags=subprocess.CREATE_NO_WINDOW)


def convert(clip, copy):
    """Make a copy any browser can play, with the same picture size, frames and timing. True if it worked."""
    about = run_converter("-i", clip).stderr
    hdr = b"arib-std-b67" in about or b"smpte2084" in about
    sound = re.search(rb"Stream #0:(\d+).*: Audio: (?!apple_apac)", about)  # newer iPhones also save a "spatial" sound track the converter can't read
    return run_converter(
        "-i", clip, "-map", "0:v:0", *(["-map", "0:" + sound[1].decode()] if sound else ["-an"]),
        "-vf", (HDR_TO_NORMAL if hdr else "") + "format=yuv420p",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "18", "-g", "30",  # a full picture every 30 frames keeps stepping through a swing quick
        "-fps_mode", "passthrough", "-c:a", "aac", "-movflags", "+faststart", copy).returncode == 0


class Handler(http.server.SimpleHTTPRequestHandler):
    server_version = "SwingLab"  # how status() recognises this program
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "text/javascript", ".mjs": "text/javascript", ".html": "text/html", ".wasm": "application/wasm",
        ".webmanifest": "application/manifest+json", ".png": "image/png",
    }

    def do_POST(self):
        """The app sends a clip the browser can't play and gets back a copy it can."""
        if self.path != "/convert" or self.headers["Origin"] != URL.rstrip("/"):  # only for SwingLab's own page
            self.send_error(403)
            return
        with tempfile.TemporaryDirectory(prefix="swinglab-") as folder:  # erased again when this is done
            clip, copy = Path(folder, "clip"), Path(folder, "copy.mp4")
            self.save_upload(clip)
            if not convert(clip, copy):
                self.send_error(422)
                return
            self.send_response(200)
            self.send_header("Content-Type", "video/mp4")
            self.send_header("Content-Length", str(copy.stat().st_size))
            self.end_headers()
            with open(copy, "rb") as f:
                shutil.copyfileobj(f, self.wfile)

    def save_upload(self, path):
        left = int(self.headers["Content-Length"])
        with open(path, "wb") as f:
            while left and (part := self.rfile.read(min(left, 1 << 20))):
                f.write(part)
                left -= len(part)

    def end_headers(self):
        self.send_header("Cache-Control", "no-cache")  # always check for a newer file; the service worker handles offline
        super().end_headers()

    def log_message(self, *args):  # pythonw has no console to write to
        pass


class Server(http.server.ThreadingHTTPServer):
    request_queue_size = 64  # a page asks for many files at once; the usual 5 turns some away and the window stays blank


if __name__ == "__main__":
    show_window = "--no-window" not in sys.argv
    s = status()
    if s == "swinglab":
        if show_window:
            open_window()
        sys.exit(0)
    if s == "other":
        say(f"Something else on this computer is using port {PORT}, so SwingLab can't start.\n\nClose that program and try again.")
        sys.exit(1)
    try:
        server = Server(("127.0.0.1", PORT), functools.partial(Handler, directory=str(HERE)))
    except OSError as e:
        say(f"SwingLab couldn't start its local server on port {PORT}.\n\n{e}")
        sys.exit(1)

    def open_when_ready():
        for _ in range(50):
            if status() == "swinglab":
                break
            time.sleep(0.1)
        open_window()
    if show_window:
        threading.Thread(target=open_when_ready, daemon=True).start()
    server.serve_forever()

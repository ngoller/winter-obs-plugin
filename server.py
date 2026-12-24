"""Pixel Burst: serves the panel and overlay to this computer only."""
import json, os, re, sys
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

PORT = int(os.environ.get("PIXELBURST_PORT", 8777))  # the tests use their own port and config
ROOT = Path(__file__).resolve().parent
CONFIG = Path(os.environ.get("PIXELBURST_CONFIG", ROOT / "config.json"))
FILES = {
    "/": ("web/panel.html", "text/html"),
    "/panel.html": ("web/panel.html", "text/html"),
    "/overlay.html": ("web/overlay.html", "text/html"),
    "/common.js": ("web/common.js", "text/javascript"),
    "/overlay.js": ("web/overlay.js", "text/javascript"),
    "/shaders.js": ("web/shaders.js", "text/javascript"),
    "/vendor/three.module.js": ("web/vendor/three.module.js", "text/javascript"),
    "/vendor/three.core.js": ("web/vendor/three.core.js", "text/javascript"),
    "/snow.js": ("web/snow.js", "text/javascript"),
    **{"/vendor/selfie/" + n: ("web/vendor/selfie/" + n, t) for n, t in {
        "selfie_segmentation.js": "text/javascript", "selfie_segmentation_solution_simd_wasm_bin.js": "text/javascript",
        "selfie_segmentation_solution_simd_wasm_bin.wasm": "application/wasm",
        "selfie_segmentation.binarypb": "application/octet-stream", "selfie_segmentation.tflite": "application/octet-stream"}.items()},
    **{"/vendor/hands/" + n: ("web/vendor/hands/" + n, t) for n, t in {
        "hands.js": "text/javascript", "hands_solution_simd_wasm_bin.js": "text/javascript", "hands_solution_packed_assets_loader.js": "text/javascript",
        "hands_solution_simd_wasm_bin.wasm": "application/wasm", "hands_solution_packed_assets.data": "application/octet-stream",
        "hands.binarypb": "application/octet-stream", "hand_landmark_lite.tflite": "application/octet-stream"}.items()},
    "/config.json": (CONFIG, "application/json"),
}
HOSTS = {f"127.0.0.1:{PORT}", f"localhost:{PORT}"}


class Handler(BaseHTTPRequestHandler):
    def do_GET(self):
        # Refuse other hostnames, so a website can't reach this through DNS tricks.
        if self.headers.get("Host") not in HOSTS:
            return self.send_error(403)
        path = self.path.split("?")[0]
        entry = FILES.get(path)
        if not entry and re.fullmatch(r"/[a-z]+\.js", path) and (ROOT / "web" / path[1:]).is_file():
            entry = ("web" + path, "text/javascript")  # new scripts in web/ work without a restart
        if not entry:
            return self.send_error(404)
        body = (ROOT / entry[0]).read_bytes()
        self.send_response(200)
        self.send_header("Content-Type", entry[1] + ("; charset=utf-8" if entry[1].startswith("text/") else ""))
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cross-Origin-Resource-Policy", "same-origin")
        self.end_headers()
        self.wfile.write(body)

    def log_message(self, *a):
        pass


def main():
    if not CONFIG.exists():
        print("First run. In OBS: Tools > WebSocket Server Settings,")
        print("tick 'Enable WebSocket server', then 'Show Connect Info'.\n")
        pw = input("Paste the server password here (right-click pastes) and press Enter: ")
        pw = "".join(c for c in pw if c.isprintable()).strip()  # a failed Ctrl+V types an invisible character
        CONFIG.write_text(json.dumps({"url": "ws://127.0.0.1:4455", "password": pw}, indent=2), "utf-8")
    try:
        ThreadingHTTPServer.request_queue_size = 64  # pages load many files at once; the default of 5 refuses some
        srv = ThreadingHTTPServer(("127.0.0.1", PORT), Handler)
    except OSError:
        sys.exit(f"Port {PORT} is busy. Pixel Burst may already be running in another window.")
    print(f"\nPixel Burst is running. Keep this window open.\nPanel: http://127.0.0.1:{PORT}/")
    print("Wrong password? Delete config.json and start again.")
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


main()

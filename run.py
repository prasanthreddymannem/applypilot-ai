import sys
import sysconfig
import webbrowser
from pathlib import Path

import uvicorn

from bank import ORIGIN, create_app


# Import before any worker or stdin reader threads start on Windows x64.
if sysconfig.get_platform() == "win-amd64":
    try:
        import numpy  # noqa: F401
        import onnxruntime  # noqa: F401
        import tokenizers  # noqa: F401
    except (ImportError, OSError):
        pass  # Basic installations use keyword retrieval.


class DesktopServer(uvicorn.Server):
    async def startup(self, sockets=None):
        await super().startup(sockets)
        if not self.started:
            return
        print(
            f"ApplyPilot is running at {ORIGIN}. Keep this window open. Press Ctrl+C to quit.",
            flush=True,
        )
        code = self.config.app.state.setup
        if code:
            print("First-run setup code:", code, flush=True)
        if "--open" in sys.argv:
            webbrowser.open(ORIGIN + (f"/#setup={code}" if code else "/"))


if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    if not (root / "dist/index.html").exists():
        sys.exit("The interface is missing. Launch ApplyPilot using start.py.")
    from dotenv import load_dotenv
    load_dotenv(root / ".env",override=False,interpolate=False,encoding="utf-8-sig")
    app = create_app(root / "data")
    config = uvicorn.Config(app, host="127.0.0.1", port=8765, access_log=False)
    DesktopServer(config).run()

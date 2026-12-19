from pathlib import Path
import uvicorn
from bank import create_app

if __name__ == "__main__":
    root = Path(__file__).resolve().parent
    app = create_app(root / "data")
    if app.state.setup:
        print("First-run setup code:", app.state.setup, flush=True)
    uvicorn.run(app, host="127.0.0.1", port=8765, access_log=False)

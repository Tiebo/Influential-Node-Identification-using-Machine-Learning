from __future__ import annotations

import json
from pathlib import Path

from app.main import app

OUT = Path(__file__).resolve().parents[1] / "openapi.json"


def main() -> None:
    spec = app.openapi()
    OUT.write_text(json.dumps(spec, indent=2), encoding="utf-8")
    print(f"OpenAPI exported to {OUT}")


if __name__ == "__main__":
    main()

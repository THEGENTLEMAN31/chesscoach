import sys
from pathlib import Path

# `pytest` sans installation : la racine `api/` doit être importable pour `app.*`.
sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

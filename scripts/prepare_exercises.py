#!/usr/bin/env python3
"""
Extracts a fast, browser-ready catalog of all 1,324 exercises from
hasaneyldrm/exercises-dataset (`exercises.json`) preserving English + Chinese
instructions, muscle taxonomy, equipment, and IDs.
"""

import json
import os

SRC = "/home/antigravity/references/exercises-dataset/exercises.json"
OUT = "/home/antigravity/human-exercise-3d/public/data/exercises.json"


def main():
    os.makedirs(os.path.dirname(OUT), exist_ok=True)
    with open(SRC, "r", encoding="utf-8") as f:
        raw = json.load(f)

    compact = []
    for e in raw:
        compact.append({
            "id": e["id"],
            "name": e["name"],
            "body_part": e["body_part"],
            "target": e["target"],
            "muscle_group": e.get("muscle_group", ""),
            "secondary_muscles": e.get("secondary_muscles", []),
            "equipment": e.get("equipment", "body weight"),
            "steps_en": e.get("instruction_steps", {}).get("en", []),
            "steps_zh": e.get("instruction_steps", {}).get("zh", []),
        })

    import gzip

    raw_json = json.dumps(compact, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    with open(OUT, "wb") as f:
        f.write(raw_json)

    zbin_out = OUT.replace(".json", ".zbin")
    gz_json = gzip.compress(raw_json, compresslevel=9)
    with open(zbin_out, "wb") as f:
        f.write(gz_json)

    print(f"Wrote {len(compact)} exercises to {OUT} ({len(raw_json) / 1024:.1f} KB) and {zbin_out} ({len(gz_json) / 1024:.1f} KB)")


if __name__ == "__main__":
    main()

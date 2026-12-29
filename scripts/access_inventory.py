"""Manual county private road and gate extracts. Retain only the named public fields."""
import json
import sys
from pathlib import Path
from local_road_sources import fetch

SOURCES = json.loads(Path('data/road-review-sources.json').read_bytes())

if __name__ == '__main__':
    failed = []
    for kind, spec in SOURCES.items():
        if len(sys.argv)>1 and kind not in sys.argv[1:]:
            continue
        try:
            fetch(kind, (spec['url'], spec['where'], spec['fields']))
        except Exception as error:
            print(kind, str(error)[:250], flush=True)
            failed.append(kind)
    if failed:
        raise RuntimeError(failed)

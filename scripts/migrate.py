"""Conservative metadata migration; never invent exact coordinates or likes."""
import json, sys
from collections import Counter
from pathlib import Path
def migrate(rows):
    counts=Counter((r["city"],r.get("lat"),r.get("lng")) for r in rows if r.get("lat") is not None and r.get("lng") is not None)
    for r in rows:
        r.setdefault("max_likes",None)
        if "precision" not in r:
            coords=r.get("lat") is not None and r.get("lng") is not None
            shared=coords and counts[(r["city"],r["lat"],r["lng"])]>1
            # Shared unlabelled coordinates are suspect, not confirmed city centres.
            r["precision"]="unconfirmed"
            if shared and not r.get("area") and not r.get("address"):
                r["location_review"]="shared_unlabelled_coordinates"
        r.setdefault("count_status","legacy_unverified")
    return rows
if __name__=="__main__":
    if len(sys.argv)!=3: raise SystemExit("usage: python scripts/migrate.py data.json migrated.json")
    p=Path(sys.argv[1]);dest=Path(sys.argv[2])
    if p.resolve()==dest.resolve(): raise SystemExit("use a separate output file")
    dest.write_text(json.dumps(migrate(json.loads(p.read_text())),ensure_ascii=False,indent=2)+"\n")

"""Build a standalone public snapshot without base64 photo shards."""
import base64, hashlib, json, re, shutil
from pathlib import Path
from migrate import migrate
ROOT = Path(__file__).resolve().parents[1]
OUT = ROOT / "dist"
def build():
    data = json.loads((ROOT / "data.json").read_text())
    if not isinstance(data, list): raise ValueError("invalid snapshot")
    data = migrate(data)
    photos = {}
    for path in sorted(ROOT.glob("photos-*.json")):
        for k, v in json.loads(path.read_text()).items():
            if k in photos and photos[k] != v: raise ValueError("conflicting photo key")
            photos[k] = v
    expected=json.loads((ROOT/"photo-index.json").read_text()) if (ROOT/"photo-index.json").exists() else {}
    if set(expected)-set(photos): raise ValueError("photo index refers to missing assets; regenerate from full source")
    tmp = ROOT / ".dist-tmp"
    if tmp.exists(): shutil.rmtree(tmp)
    tmp.mkdir()
    (tmp / "photos").mkdir()
    for r in data:
        if not all(re.fullmatch(r"https://(?:www\.)?threads\.net/t/[\w-]+", s) for s in r.get("sources", [])):
            raise ValueError("invalid source")
        p = r.get("photo") or photos.get(r["city"]+"|"+r["name"])
        r["photo"] = None
        if not p: continue
        m = re.fullmatch(r"data:image/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)", p)
        if m:
            binary = base64.b64decode(m[2], validate=True)
            ext = {"jpeg":"jpg","png":"png","webp":"webp"}[m[1]]
        elif isinstance(p,str) and p.startswith("photos/"):
            src = (ROOT / p).resolve()
            if not src.is_relative_to(ROOT / "photos") or not src.is_file(): raise ValueError("unsafe or missing photo")
            binary, ext = src.read_bytes(), src.suffix.lower().lstrip(".")
        else: raise ValueError("unsupported photo")
        if not ((ext in ("jpeg","jpg") and binary.startswith(b"\xff\xd8")) or (ext=="png" and binary.startswith(b"\x89PNG\r\n\x1a\n")) or (ext=="webp" and binary[:4]==b"RIFF" and binary[8:12]==b"WEBP")):
            raise ValueError("invalid image signature")
        filename = hashlib.sha256(binary).hexdigest()[:32] + "." + ext
        (tmp / "photos" / filename).write_bytes(binary)
        r["photo"] = "photos/" + filename
    (tmp / "data.json").write_text(json.dumps(data,ensure_ascii=False,separators=(",",":")))
    for name in ("index.html",):
        shutil.copy2(ROOT/name,tmp/name)
    (tmp / "photo-index.json").write_text("{}")
    (tmp / ".nojekyll").touch()
    if OUT.exists(): shutil.rmtree(OUT)
    tmp.rename(OUT)
    print(f"Built {len(data)} restaurants, {sum(bool(r['photo']) for r in data)} photos")
if __name__ == "__main__": build()

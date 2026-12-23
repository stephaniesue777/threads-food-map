"""Optional official Threads keyword discovery for a PRIVATE workspace.
No author fields requested or persisted; no access token in output.
This intentionally discovers shortlinks, not automatic restaurant admissions.
"""
import argparse, json, os, re, time
from datetime import datetime, timezone, timedelta
from pathlib import Path
from urllib.parse import urlencode
from urllib.request import Request, urlopen
from urllib.error import HTTPError
ENDPOINT="https://graph.threads.net/v1.0/keyword_search"
CODE=re.compile(r"[A-Za-z0-9_-]+\Z")
def read(path):
    return json.loads(path.read_text()) if path.exists() else {}
def atomic(path,obj):
    path.parent.mkdir(parents=True,exist_ok=True)
    tmp=path.with_suffix(".tmp")
    tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+"\n")
    tmp.replace(path)
def fetch(token, city, term, since, until):
    params={"q":f"{city} {term}","search_type":"RECENT","search_mode":"KEYWORD","limit":50,"fields":"shortcode,timestamp,media_type","since":str(int(since.timestamp())),"until":str(int(until.timestamp()))}
    req=Request(ENDPOINT+"?"+urlencode(params),headers={"Authorization":"Bearer "+token,"User-Agent":"FoodMapDiscovery/1.0"})
    try:
        with urlopen(req,timeout=30) as response: data=json.load(response)
    except HTTPError as e:
        # Do not log response body, headers, payload or token. Stop on limits/permissions.
        raise RuntimeError(f"Threads HTTP {e.code}; stop this run; retry only after quota/permission review") from None
    if not isinstance(data.get("data"),list): raise ValueError("unexpected API response")
    # Search result limits/continued pages imply incomplete window; don't advance watermark.
    complete=len(data["data"])<50 and not data.get("paging",{}).get("next")
    records=[]
    for item in data["data"]:
        code=item.get("shortcode","")
        if not isinstance(code,str) or not CODE.fullmatch(code): continue
        ts=item.get("timestamp")
        if not isinstance(ts,str): continue
        records.append({"source":"https://www.threads.net/t/"+code,"city":city,"timestamp":ts,"media_type":item.get("media_type")})
    return records,complete
def main():
    p=argparse.ArgumentParser()
    p.add_argument("--private-dir",required=True,type=Path)
    p.add_argument("--city",action="append",required=True)
    p.add_argument("--term",action="append",default=[])
    p.add_argument("--max-queries",type=int,default=12)
    p.add_argument("--dry-run",action="store_true")
    args=p.parse_args()
    terms=args.term or ["脆饭","脆糕","面包 脆饭","甜品 脆饭"]
    queries=[(c,t) for c in args.city for t in terms]
    if len(queries)>args.max_queries or args.max_queries<1: raise SystemExit("query budget exceeded")
    if args.dry_run:
        print(json.dumps(queries,ensure_ascii=False));return
    token=os.environ.get("THREADS_ACCESS_TOKEN")
    if not token: raise SystemExit("THREADS_ACCESS_TOKEN missing; no requests made")
    path=args.private_dir/"discovery.json"
    state=read(path)
    watermarks=state.get("watermarks",{})
    candidates=state.get("candidates",{})
    now=datetime.now(timezone.utc)
    for city,term in queries:
        query=city+"|"+term
        old=watermarks.get(query)
        since=(datetime.fromisoformat(old) if old else now)-timedelta(days=7)
        records,complete=fetch(token,city,term,since,now)
        for item in records:candidates[city+"|"+item["source"]]=item
        if complete:watermarks[query]=now.isoformat()
        atomic(path,{"watermarks":watermarks,"candidates":candidates})
        print(f"{query}: {len(records)} candidates; "+("watermark advanced" if complete else "incomplete, review/narrow query"))
        time.sleep(2)
if __name__=="__main__":main()

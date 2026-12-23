"""Merge privately reviewed source evidence. Never store raw posts or authors.
Input: existing public snapshot, private ledger, private reviewed batch, blacklist.
The new snapshot and ledger are written to separate output files for review.
"""
import argparse, json, re, unicodedata
from collections import defaultdict
from pathlib import Path
SHORT = re.compile(r"https://(?:www\.)?(?:threads\.net|threads\.com)/t/([A-Za-z0-9_-]+)\Z")
CATEGORIES = {"泰国菜":"泰餐","泰菜":"泰餐","上海菜":"本帮菜","韩式":"韩餐","甜品":"面包甜品","糖水甜品":"面包甜品","粤菜酒家":"粤菜","奶茶/茶饮":"茶饮"}
def norm(s):
    return "".join(unicodedata.normalize("NFKC",s).casefold().split())
def key(name, city):
    if not isinstance(name,str) or not isinstance(city,str) or not norm(name) or not norm(city): raise ValueError("name/city required")
    return norm(city)+"|"+norm(name)
def source(s):
    m=SHORT.fullmatch(s)
    if not m: raise ValueError("only Threads short links accepted")
    return "https://www.threads.net/t/"+m[1]
def merge(rows, ledger, batch, blacklist, aliases=None):
    aliases=aliases or {}
    def canonical(k):
        seen=set()
        while k in aliases:
            if k in seen: raise ValueError("alias cycle")
            seen.add(k); target=aliases[k]
            if not isinstance(target,str) or target.split("|",1)[0]!=k.split("|",1)[0]: raise ValueError("cross-city alias")
            k=target
        return k
    blocked={canonical(key(x["name"],x["city"])) for x in blacklist}
    existing={}
    for r in rows:
        k=canonical(key(r["name"],r["city"]))
        if k in existing: raise ValueError("existing duplicate; manual resolution needed")
        existing[k]=dict(r)
    grouped=defaultdict(dict)
    for e in [*ledger,*batch]:
        if e.get("reviewed") is not True: continue
        k=canonical(key(e["name"],e["city"]))
        if k in blocked: continue
        url=source(e["source"])
        sentiment=e.get("sentiment")
        if sentiment not in ("positive","negative","mixed","unknown"): raise ValueError("invalid sentiment")
        likes=e.get("likes")
        if likes is not None and (type(likes) is not int or likes<0): raise ValueError("invalid likes")
        clean={"name":e["name"],"city":e["city"],"source":url,"sentiment":sentiment,"likes":likes,"reviewed":True}
        # A source link uniquely identifies a post OR reply, not the parent collection.
        old=grouped[k].get(url)
        if old:
            if old["sentiment"] != sentiment: clean["sentiment"]="mixed"
            valid=[x for x in (old["likes"],likes) if x is not None]
            clean["likes"]=max(valid,default=None)
        grouped[k][url]=clean
    report={"added":[],"updated":[],"review":[],"blocked":len(blocked)}
    for k, by_url in grouped.items():
        ev=list(by_url.values())
        positive=[e for e in ev if e["sentiment"]=="positive"]
        if any(e["sentiment"] in ("negative","mixed") for e in ev):
            report["review"].append({"key":k,"reason":"negative/mixed source"})
            # Existing legacy entries are not silently removed; publishing requires review.
            continue
        if not positive: continue
        most=max((e["likes"] for e in positive if e["likes"] is not None),default=None)
        urls=sorted(e["source"] for e in positive)
        if k in existing:
            r=existing[k]
            previous=set(map(source,r.get("sources",[])))
            # Legacy count has no event-level breakdown. Do not add uncertain overlapping counts.
            r["sources"]=sorted(previous|set(urls))
            r["verified_mentions"]=len(positive)
            r["verified_max_likes"]=most
            r["mentions"]=max(r.get("mentions",0),len(positive))
            if most is not None: r["max_likes"]=max(r.get("max_likes") or 0,most)
            report["updated"].append(k)
            continue
        if len(positive)<2 and (most is None or most<10):
            report["review"].append({"key":k,"reason":"insufficient evidence"})
            continue
        # Alias-first ordering must not reject a confirmed canonical name:
        # search the whole group for canonical-name evidence before review.
        e=next((x for x in positive if key(x["name"],x["city"])==k),None)
        if e is None:
            report["review"].append({"key":k,"reason":"canonical name not confirmed"});continue
        name,city=e["name"],e["city"]
        # Possible branch/alias matches must be reviewed separately, not guessed.
        existing[k]={"name":name,"city":city,"area":"","cuisine":"未分类","signature":"","description":"","mentions":len(positive),"max_likes":most,"verified_mentions":len(positive),"verified_max_likes":most,"count_status":"verified","photo":None,"lat":None,"lng":None,"address":"","precision":"unconfirmed","sources":urls}
        report["added"].append(k)
    result=[r for k,r in existing.items() if k not in blocked]
    return result,[e for by_url in grouped.values() for e in by_url.values()],report
def read(p): return json.loads(Path(p).read_text())
def write(p,obj):
    p=Path(p); p.parent.mkdir(parents=True,exist_ok=True)
    tmp=p.with_suffix(p.suffix+".tmp");tmp.write_text(json.dumps(obj,ensure_ascii=False,indent=2)+"\n");tmp.replace(p)
def main():
    p=argparse.ArgumentParser()
    for arg in ("snapshot","ledger","batch","blacklist","out","ledger-out","report"): p.add_argument("--"+arg,required=True)
    p.add_argument("--aliases")
    args=p.parse_args()
    values=merge(read(args.snapshot),read(args.ledger),read(args.batch),read(args.blacklist),read(args.aliases) if args.aliases else None)
    for path,obj in zip((args.out,args.ledger_out,args.report),values):write(path,obj)
if __name__=="__main__":main()

import json,os,re,time,subprocess,collections,urllib.request,datetime as D
T=os.environ["TOKEN"];A=os.environ["ACC"];U=os.environ["APP_URL"]
def post(url,b):
    r=urllib.request.Request(url,json.dumps(b).encode(),{"Authorization":"Bearer "+T,"Content-Type":"application/json"})
    try: return json.load(urllib.request.urlopen(r,timeout=60))
    except urllib.error.HTTPError as e: return {"http":e.code,"b":e.read().decode()[:600]}
now=D.datetime.now(D.timezone.utc);iso=lambda d:d.strftime("%Y-%m-%dT%H:%M:%SZ")
def gql(dims,days,off=0,limit=2000):
    q='query($a:String!,$d:Time!,$e:Time!){viewer{accounts(filter:{accountTag:$a}){workersInvocationsAdaptive(limit:%d,filter:{datetime_geq:$d,datetime_leq:$e,scriptName:"app"}){sum{requests errors subrequests} quantiles{cpuTimeP50 cpuTimeP75 cpuTimeP90 cpuTimeP99 wallTimeP50 wallTimeP90} dimensions{%s}}}}}'%(limit,dims)
    r=post("https://api.cloudflare.com/client/v4/graphql",{"query":q,"variables":{"a":A,"d":iso(now-D.timedelta(days=days+off)),"e":iso(now-D.timedelta(days=off))}})
    try: return r["data"]["viewer"]["accounts"][0]["workersInvocationsAdaptive"]
    except Exception: print("GQL error",json.dumps(r)[:600]); return []
f=lambda r:" ".join("%s=%.1f"%(k,v/1000) for k,v in r["quantiles"].items() if v is not None)

def tq(b): return post(f"https://api.cloudflare.com/client/v4/accounts/{A}/workers/observability/telemetry/query",b)
ms=lambda d:int(d.timestamp()*1000)

from concurrent.futures import ThreadPoolExecutor
norm=lambda p:re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27,}","[id]",re.sub(r"/(unirme|invitacion)/[^/?]+",r"/\1/[x]",p or "?")).split("?")[0]
def win(h):
    e=now-D.timedelta(hours=h);s=e-D.timedelta(hours=3)
    r=tq({"queryId":"m","timeframe":{"from":ms(s),"to":ms(e)},"view":"events","limit":1000,"parameters":{"datasets":["cloudflare-workers"],"filters":[],"filterCombination":"and"}})
    return ((r.get("result") or {}).get("events") or {}).get("events") or []
with ThreadPoolExecutor(4) as ex: allx=[x for l in ex.map(win,range(0,24*7,3)) for x in l]
q=lambda l,p:sorted(l)[min(len(l)-1,int(len(l)*p))]
g=collections.defaultdict(list);seen=set();last={};uas=collections.Counter();uap=collections.Counter()
for x in sorted(allx,key=lambda x:x.get("timestamp") or 0):
    w=x.get("$workers") or {};m=x.get("$metadata") or {};i=m.get("requestId") or m.get("id")
    if w.get("cpuTimeMs") is None or i in seen: continue
    seen.add(i);rq=(w.get("event") or {}).get("request") or {};hd={k.lower():v for k,v in (rq.get("headers") or {}).items()}
    p=rq.get("path") or re.sub(r"https?://[^/]+","",rq.get("url") or "") or m.get("trigger") or "?"
    k="PREF" if hd.get("next-router-prefetch") else "RSC" if hd.get("rsc") else rq.get("method") or "?"
    col=(rq.get("cf") or {}).get("colo")
    ua=hd.get("user-agent") or "?";kind=("curl" if "curl" in ua else "playwright/headless" if re.search("Headless|Playwright",ua) else "bot" if re.search(r"bot|spider|crawl|python|Go-http|node|scan",ua,re.I) else "pg_net" if "pg_net" in ua else "iphone" if "iPhone" in ua else "android" if "Android" in ua else "mac/win" if re.search("Macintosh|Windows|Linux",ua) else ua[:20])
    us=col in ("IAD","SEA","DFW","ATL","PDX","LAX","ORD","SJC","PHX","DEN","IAH","MIA","EWR","CMH","BOS","SLC","MSP","DTW","CLT","SFO","MCI","OMA","SAT","AUS")
    uas[(kind,"EEUU" if us else "otros")]+=1
    if norm(p) in ("/","/ingresar","/acceso/alumno"): uap[(norm(p),kind,"EEUU" if us else "otros")]+=1
    t=x.get("timestamp") or 0;gap=(t-last.get("t",0))/60000;last["t"]=t
    g[(norm(p),k)].append((w["cpuTimeMs"],w.get("wallTimeMs") or 0,gap,col,us or kind in ("curl","bot","playwright/headless","pg_net")))
al=[v for l in g.values() for v in l];tot=sum(v[0] for v in al)
print("== pedidos",len(al),"eventos",len(allx),"cpu ms",tot)
for lo,hi in ((0,.1),(.1,1),(1,5),(5,30),(30,1e9)):
    l=[v for v in al if lo<=v[2]<hi]
    if l: print("pausa previa min",lo,hi,"n",len(l),"cpu50",q([v[0] for v in l],.5),"cpu90",q([v[0] for v in l],.9),"wall50",q([v[1] for v in l],.5),"wall90",q([v[1] for v in l],.9))
print("colos",collections.Counter(v[3] for v in al).most_common(8))
for lab,f2 in (('GitHub/curl/bots',lambda v:v[4]),('personas',lambda v:not v[4])):
    l=[v for v in al if f2(v)];print(lab,len(l),'cpu%',round(100*sum(v[0] for v in l)/tot,1),'cpu50',q([v[0] for v in l],.5),'cpu90',q([v[0] for v in l],.9),'wall50',q([v[1] for v in l],.5),'wall90',q([v[1] for v in l],.9))
print('agentes',uas.most_common(14))
print('entrada por agente',uap.most_common(24))
for (p,k),v in sorted([(a,[x for x in b if not x[4]]) for a,b in g.items() if any(not x[4] for x in b)],key=lambda i:-sum(c[0] for c in i[1]))[:22]:
    c=[x[0] for x in v];w=[x[1] for x in v]
    fr=sum(x>=120 for x in c)
    print(f"frio={fr} {p:46} {k:4} n={len(v):4} cpu%={100*sum(c)/tot:4.1f} cpu25={q(c,.25)} 50={q(c,.5)} 90={q(c,.9)} wall50={q(w,.5)} 90={q(w,.9)}")

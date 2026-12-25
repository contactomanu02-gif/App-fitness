import json,os,re,time,subprocess,collections,urllib.request,datetime as D
T=os.environ["TOKEN"];A=os.environ["ACC"];U=os.environ["APP_URL"]
def post(url,b):
    r=urllib.request.Request(url,json.dumps(b).encode(),{"Authorization":"Bearer "+T,"Content-Type":"application/json"})
    try: return json.load(urllib.request.urlopen(r,timeout=60))
    except urllib.error.HTTPError as e: return {"http":e.code,"b":e.read().decode()[:600]}
now=D.datetime.now(D.timezone.utc);iso=lambda d:d.strftime("%Y-%m-%dT%H:%M:%SZ")
def tq(b): return post(f"https://api.cloudflare.com/client/v4/accounts/{A}/workers/observability/telemetry/query",b)
ms=lambda d:int(d.timestamp()*1000)

from concurrent.futures import ThreadPoolExecutor
norm=lambda p:re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27,}","[id]",re.sub(r"/(unirme|invitacion)/[^/?]+",r"/\1/[x]",p or "?")).split("?")[0]

PUB=D.datetime(2026,12,25,7,58,41,tzinfo=D.timezone.utc)
q=lambda l,p:sorted(l)[min(len(l)-1,int(len(l)*p))]
P=["/ingresar","/","/acceso/alumno","/unirme"]
def curl(p):
    o=subprocess.run(["curl","-s","-o","/dev/null","-m","20","-w","%{http_code} %{time_starttransfer}",U+p],capture_output=True,text=True).stdout.split()
    return o[0],float(o[1])*1000
for p in P:
    r=[curl(p) for _ in range(10)];l=[x[1] for x in r]
    print("curl",p,collections.Counter(x[0] for x in r),"primera %.0f ms, p50 %.0f"%(l[0],q(l,.5)))
time.sleep(45)
def win(a):
    s,e=a
    r=tq({"queryId":"m","timeframe":{"from":ms(s),"to":ms(e)},"view":"events","limit":1000,"parameters":{"datasets":["cloudflare-workers"],"filters":[],"filterCombination":"and"}})
    return ((r.get("result") or {}).get("events") or {}).get("events") or []
now=D.datetime.now(D.timezone.utc)
W=[(PUB-D.timedelta(hours=h+3),PUB-D.timedelta(hours=h)) for h in range(0,72,3)]+[(PUB,now)]
with ThreadPoolExecutor(4) as ex: allx=[x for l in ex.map(win,W) for x in l]
g=collections.defaultdict(list);seen=set();out=collections.Counter()
for x in allx:
    w=x.get("$workers") or {};m=x.get("$metadata") or {};i=m.get("requestId") or m.get("id")
    if w.get("cpuTimeMs") is None or i in seen: continue
    seen.add(i);rq=(w.get("event") or {}).get("request") or {};hd={k.lower():v for k,v in (rq.get("headers") or {}).items()}
    p=norm(rq.get("path") or re.sub(r"https?://[^/]+","",rq.get("url") or ""));e="despues" if (x.get("timestamp") or 0)>=ms(PUB) else "antes"
    ua=hd.get("user-agent") or "";k="curl" if "curl" in ua else "otros"
    out[(e,w.get("outcome"))]+=1;g[(p if p in P or p in("/app","/panel") else "resto",k,e)].append((w["cpuTimeMs"],w.get("wallTimeMs") or 0))
print("resultados",dict(out))
for a,v in sorted(g.items()):
    c=[x[0] for x in v];w=[x[1] for x in v]
    print(a,"n",len(v),"cpu50",q(c,.5),"cpu90",q(c,.9),"max",max(c),"wall50",q(w,.5),"wall90",q(w,.9))

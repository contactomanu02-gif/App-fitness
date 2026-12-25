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
for off in (0,7,14,21):
    print("== semana hace",off,"dias")
    for r in gql("status",7,off): print(r["dimensions"]["status"],r["sum"],f(r))
print("== por dia")
for r in sorted(gql("date status",28),key=lambda r:(r["dimensions"]["date"],r["dimensions"]["status"])): print(r["dimensions"]["date"],r["dimensions"]["status"],r["sum"]["requests"],f(r))
print("== horas con cortes")
for r in gql("datetimeHour status",28):
    if r["dimensions"]["status"]!="success" and r["dimensions"]["status"]!="clientDisconnected": print(r["dimensions"],r["sum"]["requests"],f(r))
print("== telemetria por ruta")
norm=lambda p:re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27,}","[id]",re.sub(r"/(unirme|invitacion)/[^/?]+",r"/\1/[x]",p or "?")).split("?")[0]
g=collections.defaultdict(list);seen=set();shown=False
for h in range(0,24*7,3):
    e=now-D.timedelta(hours=h);s=e-D.timedelta(hours=3)
    r=post(f"https://api.cloudflare.com/client/v4/accounts/{A}/workers/observability/telemetry/query",{"queryId":"m","timeframe":{"from":int(s.timestamp()*1000),"to":int(e.timestamp()*1000)},"view":"events","limit":2000,"parameters":{"datasets":["cloudflare-workers"],"filters":[],"filterCombination":"and"}})
    ev=((r.get("result") or {}).get("events") or {}).get("events") or []
    if not ev and not shown: print("sin eventos:",json.dumps(r)[:400]); shown=True
    for x in ev:
        w=x.get("$workers") or {};rq=(w.get("event") or {}).get("request") or {}
        i=w.get("requestId")
        if not rq or i in seen or w.get("cpuTimeMs") is None: continue
        seen.add(i)
        hd=rq.get("headers") or {}
        p=rq.get("path") or re.sub(r"https?://[^/]+","",rq.get("url") or "")
        k="PREF" if hd.get("next-router-prefetch") else "RSC" if (hd.get("rsc") or "_rsc" in str(rq.get("search"))) else rq.get("method")
        g[(norm(p),k)].append((w["cpuTimeMs"],w.get("wallTimeMs") or 0,w.get("outcome")))
q=lambda l,p:sorted(l)[min(len(l)-1,int(len(l)*p))]
tot=sum(c for v in g.values() for c,_,_ in v) or 1
print("eventos",len(seen),"cpu total ms",tot)
for (p,k),v in sorted(g.items(),key=lambda i:-sum(c for c,_,_ in i[1]))[:70]:
    c=[x[0] for x in v];w=[x[1] for x in v]
    print(f"{p:52} {k:5} n={len(v):4} cpu%={100*sum(c)/tot:4.1f} p50={q(c,.5)} p90={q(c,.9)} max={max(c)} wall50={q(w,.5)} wall90={q(w,.9)} cortes={sum(x[2]!='ok' for x in v)}")
print("== pedidos publicos desde afuera")
for p in ("/","/ingresar","/acceso/alumno","/version.json","/sw.js","/icons/icon-192.png"):
    o=[subprocess.run(["curl","-s","-o","/dev/null","--compressed","-w","%{http_code} ttfb=%{time_starttransfer} size=%{size_download}",U+p],capture_output=True,text=True).stdout for _ in range(3)]
    print(p,o)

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
print("== ventanas de 6 h")
allx=[]
for h in range(0,24*7,6):
    e=now-D.timedelta(hours=h);s=e-D.timedelta(hours=6)
    r=tq({"queryId":"m","timeframe":{"from":ms(s),"to":ms(e)},"view":"events","limit":100,"parameters":{"datasets":["cloudflare-workers"],"filters":[],"filterCombination":"and"}})
    res=r.get("result") or {};ev=(res.get("events") or {}).get("events") or [];allx+=ev
    print(h,len(ev),"count",(res.get("events") or {}).get("count"),"keys",list(res)[:8],str(r.get("errors"))[:150],str(r.get("b"))[:200] if "b" in r else "")
print("claves ejemplo",[sorted((x.get("$workers") or {}).keys()) for x in allx[:2]], [sorted(x.keys()) for x in allx[:2]])
norm=lambda p:re.sub(r"[0-9a-f]{8}-[0-9a-f-]{27,}","[id]",re.sub(r"/(unirme|invitacion)/[^/?]+",r"/\1/[x]",p or "?")).split("?")[0]
g=collections.defaultdict(list);seen=set()
for x in allx:
    w=x.get("$workers") or {};rq=(w.get("event") or {}).get("request") or {}
    if w.get("cpuTimeMs") is None or w.get("requestId") in seen: continue
    seen.add(w.get("requestId"))
    p=rq.get("path") or re.sub(r"https?://[^/]+","",rq.get("url") or "") or (x.get("$metadata") or {}).get("trigger") or "?"
    g[norm(p)].append((w["cpuTimeMs"],w.get("wallTimeMs") or 0))
for p,v in sorted(g.items(),key=lambda i:-sum(c for c,_ in i[1])): print(p,"n",len(v),"cpu",sorted(c for c,_ in v)[:40],"wall",sorted(w for _,w in v)[:40])
print("== calculos por ruta")
C=lambda op,k:{"operator":op,"key":k,"keyType":"number","alias":op+k[-9:]}
r=tq({"queryId":"c","timeframe":{"from":ms(now-D.timedelta(days=6)),"to":ms(now)},"view":"calculations","limit":60,"parameters":{"datasets":["cloudflare-workers"],"filters":[],"filterCombination":"and","calculations":[{"operator":"count","alias":"n"},C("median","$workers.cpuTimeMs"),C("p90","$workers.cpuTimeMs"),C("median","$workers.wallTimeMs"),C("p90","$workers.wallTimeMs")],"groupBys":[{"type":"string","value":"$workers.event.request.path"}]}})
cs=(r.get("result") or {}).get("calculations")
if not cs: print(json.dumps(r)[:900])
else:
    t=collections.defaultdict(dict)
    for c in cs:
        for a in c.get("aggregates") or []: 
            k=norm(str((a.get("groups") or [{}])[0].get("value")));t[k].setdefault(c.get("alias"),[]).append(a.get("value"))
    for k,v in t.items(): print(k,{a:b[:6] for a,b in v.items()})
print("== ubicacion y claves")
for p in ("/ingresar","/ingresar","/version.json"):
    o=subprocess.run(["curl","-sI",U+p],capture_output=True,text=True).stdout
    print(p,[l for l in o.splitlines() if re.match(r"(cf-|server-timing|cache-control|x-)",l,re.I)])
j=post(f"https://api.cloudflare.com/client/v4/graphql",{"query":"{__typename}"});
r=urllib.request.Request(f"https://api.cloudflare.com/client/v4/accounts/{A}/workers/services/app",headers={"Authorization":"Bearer "+T})
try:
    d=json.load(urllib.request.urlopen(r))["result"]["default_environment"]["script"];print({k:d.get(k) for k in ("placement_mode","placement_status","placement","last_deployed_from","usage_model","compatibility_date")})
except Exception as e: print("servicio",e)
print("jwks",[k.get("alg") for k in json.load(urllib.request.urlopen("https://jixprysxcuyzpvreohgi.supabase.co/auth/v1/.well-known/jwks.json")).get("keys",[])])

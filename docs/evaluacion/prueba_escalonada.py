#!/usr/bin/env python3
"""Carga escalonada moderada solo a health check. API_URL permite apuntar a staging."""
import concurrent.futures, json, os, shutil, statistics, time, urllib.error, urllib.request
from pathlib import Path
URL=os.getenv('API_URL','https://novabank-cis-api-zilo.onrender.com/health/db')
COUNT=int(os.getenv('REQUESTS_PER_STAGE','60'))

def cpu_ticks():
    fields=Path('/proc/stat').read_text().splitlines()[0].split()[1:]
    vals=list(map(int,fields)); return sum(vals),sum(vals[:3])
def net_bytes():
    vals=[]
    for line in Path('/proc/net/dev').read_text().splitlines()[2:]:
        iface,data=line.split(':',1); fields=list(map(int,data.split()))
        if iface.strip()!='lo': vals.extend((fields[0],fields[8]))
    return sum(vals[::2]),sum(vals[1::2])
def resources():
    m={}
    for line in Path('/proc/meminfo').read_text().splitlines():
        key,val=line.split(':',1); m[key]=int(val.strip().split()[0])*1024
    return {'host_mem_total_bytes':m['MemTotal'],'host_mem_available_bytes':m['MemAvailable'],'root_disk_total_bytes':shutil.disk_usage('/').total,'root_disk_free_bytes':shutil.disk_usage('/').free,'host_cpu_count':os.cpu_count(),'host_net_rx_tx_bytes':net_bytes()}
def hit(_):
    start=time.perf_counter()
    try:
        q=urllib.request.Request(URL,headers={'User-Agent':'CIS-Rubrica-Load/1.0'})
        with urllib.request.urlopen(q,timeout=60) as r:
            b=r.read(); code=r.status
        return round((time.perf_counter()-start)*1000,2),code,b[:100].decode(errors='replace')
    except Exception as e:return round((time.perf_counter()-start)*1000,2),type(e).__name__,''
def main():
    warm=[hit(i) for i in range(3)]
    before=resources(); cpu0=cpu_ticks(); net0=net_bytes(); started=time.perf_counter(); stages=[]
    for concurrency in (1,5,10,20):
        stage_start=time.perf_counter()
        with concurrent.futures.ThreadPoolExecutor(max_workers=concurrency) as pool: vals=list(pool.map(hit,range(COUNT)))
        elapsed=time.perf_counter()-stage_start; lat=sorted(x[0] for x in vals)
        stages.append({'concurrency':concurrency,'requests':len(vals),'success':sum(x[1]==200 for x in vals),'errors':sum(x[1]!=200 for x in vals),'p50_ms':round(statistics.median(lat),1),'p95_ms':round(lat[min(len(lat)-1,int(len(lat)*.95))],1),'p99_ms':round(lat[min(len(lat)-1,int(len(lat)*.99))],1),'max_ms':round(max(lat),1),'rps':round(len(vals)/elapsed,2),'error_types':sorted({str(x[1]) for x in vals if x[1]!=200})})
    wall=time.perf_counter()-started; after=resources(); cpu1=cpu_ticks(); net1=net_bytes()
    total, busy=cpu1[0]-cpu0[0],cpu1[1]-cpu0[1]
    data={'url':URL,'requests_per_stage':COUNT,'warmup_success':sum(x[1]==200 for x in warm),'elapsed_seconds':round(wall,2),'stages':stages,'runner_only':{'platform':os.uname().sysname+' '+os.uname().release,'host_cpu_count':os.cpu_count(),'host_cpu_busy_percent':round(100*busy/total,2) if total else None,'host_mem_available_before_bytes':before['host_mem_available_bytes'],'host_mem_available_after_bytes':after['host_mem_available_bytes'],'host_root_disk_free_bytes':after['root_disk_free_bytes'],'host_network_rx_bytes':net1[0]-net0[0],'host_network_tx_bytes':net1[1]-net0[1],'warning':'These are load-generator host measurements, not Render service resource metrics.'}}
    Path(__file__).with_name('carga-caliente.json').write_text(json.dumps(data,indent=2)+'\n')
    print(json.dumps(data,indent=2))
if __name__=='__main__':main()

#!/usr/bin/env python3
"""Simula terminación y reinicio manual de API local aislada; no toca Render."""
import json, os, subprocess, time, urllib.request, urllib.error
from pathlib import Path
repo=Path(__file__).resolve().parents[2]; back=repo/'back'; port='43127'; url=f'http://127.0.0.1:{port}/health'
env=dict(os.environ,NODE_ENV='test',PORT=port,DATABASE_URL='postgresql://test:test@127.0.0.1:1/test',JWT_ACCESS_SECRET='local-recovery-test-secret-at-least-32',JWT_REFRESH_SECRET='local-recovery-refresh-secret-at-least-32',ENCRYPTION_KEY='0'*64,TRUST_PROXY_HOPS='0')
def start():return subprocess.Popen(['node','dist/index.js'],cwd=back,env=env,stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
def status(path):
 try:
  with urllib.request.urlopen(f'http://127.0.0.1:{port}/{path}',timeout=2) as r:return r.status
 except urllib.error.HTTPError as e:return e.code
 except Exception:return 0
def healthy():return status('health')==200
p=start(); deadline=time.monotonic()+20
while time.monotonic()<deadline and not healthy():time.sleep(.1)
assert healthy(),'API local no inició'
liveness_with_db_down=status('health'); readiness_with_db_down=status('health/db')
assert liveness_with_db_down==200 and readiness_with_db_down==500, 'health check no detectó la DB simulada'
p.terminate();p.wait(timeout=5)
down_detected=not healthy(); time.sleep(1); started=time.monotonic();p=start();deadline=started+20
while time.monotonic()<deadline and not healthy():time.sleep(.1)
rto=time.monotonic()-started
assert healthy(),'API local no recuperó'
p.terminate();p.wait(timeout=5)
data={'scenario':'terminación SIGTERM y reinicio manual de proceso API en localhost','database':'no consultada en este escenario; sin PostgreSQL local','outage_detected':down_detected,'recovery_time_seconds':round(rto,2),'health_after_restart':200,'simulated_db_unavailable':{'liveness_http':liveness_with_db_down,'readiness_http':readiness_with_db_down},'production_touched':False,'note':'Prueba de recuperación de proceso, no demuestra HA del proveedor ni recuperación de datos.'}
Path(__file__).with_name('recuperacion-local.json').write_text(json.dumps(data,indent=2)+'\n');print(json.dumps(data,indent=2))

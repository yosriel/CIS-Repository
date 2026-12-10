#!/usr/bin/env python3
"""Ensaya promoción y restauración con datos ficticios en PostgreSQL local."""
import json
import os
import secrets
import socket
import subprocess
import tempfile
import time
from datetime import datetime, timezone
from pathlib import Path
from urllib.error import HTTPError, URLError
from urllib.request import urlopen

BACK = Path(__file__).resolve().parents[2] / "back"
MARKER = "SELECT string_agg(id::text, ',' ORDER BY id) FROM rubrica_marcadores"


def free_port():
    with socket.socket() as sock:
        sock.bind(("127.0.0.1", 0))
        return sock.getsockname()[1]


def seconds(since):
    return round(time.monotonic() - since, 3)


def http_status(port, path):
    try:
        with urlopen(f"http://127.0.0.1:{port}{path}", timeout=7) as response:
            return response.status
    except HTTPError as error:
        return error.code
    except (URLError, TimeoutError):
        return 0


def wait_for(check, description):
    deadline = time.monotonic() + 15
    while time.monotonic() < deadline:
        if check():
            return
        time.sleep(0.1)
    raise RuntimeError(description)


def exercise(root, password):
    primary, standby = root / "primary", root / "standby"
    primary_port, standby_port, api_port = free_port(), free_port(), free_port()
    pgbin = Path(os.environ["PG_BIN"]) if os.getenv("PG_BIN") else None
    pg_env = dict(os.environ, PGPASSWORD=password, PGHOST="127.0.0.1", PGUSER="cis_dr")
    api = None

    def pg(binary, *args):
        cmd = [str(pgbin / binary) if pgbin else binary, *map(str, args)]
        result = subprocess.run(cmd, env=pg_env, capture_output=True, text=True, timeout=50)
        if result.returncode:
            raise RuntimeError(f"Falló {binary}: {result.stderr.strip()}")
        return result.stdout.strip()

    def sql(port, query, database="postgres"):
        return pg("psql", "-XAt", "-v", "ON_ERROR_STOP=1", "-p", port, "-d", database, "-c", query)

    def start_pg(data, port):
        pg("pg_ctl", "-D", data, "-l", root / f"{data.name}.log", "-w", "start",
           "-o", f"-h 127.0.0.1 -p {port} -k {root}")

    def stop_pg(data):
        pg("pg_ctl", "-D", data, "-m", "fast", "-w", "stop")

    def app_env(port, database):
        return dict(os.environ, NODE_ENV="test", PORT=str(api_port),
                    DATABASE_URL=f"postgresql://cis_dr:{password}@127.0.0.1:{port}/{database}",
                    JWT_ACCESS_SECRET=secrets.token_hex(32), JWT_REFRESH_SECRET=secrets.token_hex(32),
                    ENCRYPTION_KEY=secrets.token_hex(32), TRUST_PROXY_HOPS="0")

    def start_api(port, database):
        with (root / "api.log").open("ab") as log:
            return subprocess.Popen(["node", "dist/index.js"], cwd=BACK,
                                    env=app_env(port, database), stdout=log, stderr=log)

    def stop_api():
        if api and api.poll() is None:
            api.terminate()
            api.wait(timeout=8)

    try:
        pwfile = root / "pg_password"
        pwfile.write_text(password + "\n")
        pg("initdb", "-D", primary, "-U", "cis_dr", "--auth-local=trust",
           "--auth-host=scram-sha-256", "--pwfile", pwfile)
        pwfile.unlink()
        start_pg(primary, primary_port)
        sql(primary_port, "CREATE DATABASE cis")
        result = subprocess.run(["npm", "run", "prisma:migrate"], cwd=BACK,
                                env=app_env(primary_port, "cis"), capture_output=True, text=True, timeout=90)
        if result.returncode:
            raise RuntimeError("Falló la migración de la base aislada")
        migrations = int(sql(primary_port, "SELECT count(*) FROM _prisma_migrations WHERE finished_at IS NOT NULL", "cis"))
        sql(primary_port, "CREATE TABLE rubrica_marcadores (id int PRIMARY KEY); INSERT INTO rubrica_marcadores VALUES (1)", "cis")
        snapshot = time.monotonic()
        backup = root / "snapshot.dump"
        pg("pg_dump", "-p", primary_port, "-Fc", "-f", backup, "cis")
        dump_s = seconds(snapshot)
        pg("pg_basebackup", "-p", primary_port, "-D", standby, "-R", "-X", "stream", "--checkpoint=fast", "-w")
        with (standby / "postgresql.auto.conf").open("a") as config:
            config.write(f"\nprimary_conninfo = 'host=127.0.0.1 port={primary_port} user=cis_dr password={password}'\n")
        start_pg(standby, standby_port)
        sql(primary_port, "INSERT INTO rubrica_marcadores VALUES (2)", "cis")
        wait_for(lambda: sql(standby_port, MARKER, "cis") == "1,2", "El marcador no llegó al standby")
        assert sql(standby_port, "SELECT pg_is_in_recovery()") == "t"
        api = start_api(primary_port, "cis")
        wait_for(lambda: http_status(api_port, "/health/db") == 200, "API no disponible antes de la falla")

        failure = time.monotonic()
        stop_pg(primary)
        readiness_failed = http_status(api_port, "/health/db")
        liveness = http_status(api_port, "/health")
        detection_s = seconds(failure)
        assert (liveness, readiness_failed) == (200, 503)
        pg("pg_ctl", "-D", standby, "-w", "promote")
        sql(standby_port, "INSERT INTO rubrica_marcadores VALUES (3)", "cis")
        stop_api()
        api = start_api(standby_port, "cis")
        wait_for(lambda: http_status(api_port, "/health/db") == 200, "La API no reconectó al standby promovido")
        failover_s = seconds(failure)
        assert sql(standby_port, MARKER, "cis") == "1,2,3"
        stop_api()

        restore_started = time.monotonic()
        sql(standby_port, "CREATE DATABASE cis_restore")
        pg("pg_restore", "-p", standby_port, "--exit-on-error", "--no-owner",
           "--single-transaction", "-d", "cis_restore", backup)
        assert sql(standby_port, MARKER, "cis_restore") == "1"
        assert int(sql(standby_port, "SELECT count(*) FROM _prisma_migrations", "cis_restore")) == migrations
        api = start_api(standby_port, "cis_restore")
        wait_for(lambda: http_status(api_port, "/health/db") == 200, "La API no inició con la restauración")
        return {
            "utc": datetime.now(timezone.utc).isoformat(), "postgres": pg("pg_ctl", "--version"),
            "scope": "local, tres bases lógicas aisladas, migraciones reales y marcadores ficticios",
            "migrations": migrations,
            "failover": {"detection_seconds": detection_s, "liveness_during_fault": liveness,
                         "readiness_during_fault": readiness_failed, "api_ready_seconds": failover_s,
                         "pre_fault_markers_lost": 0, "new_write_verified": True,
                         "method": "replicación física, promoción manual y reconexión de la API"},
            "restore": {"dump_seconds": dump_s, "backup_bytes": backup.stat().st_size,
                        "api_ready_seconds": seconds(restore_started), "snapshot_age_at_fault_seconds": round(failure - snapshot, 3),
                        "pre_fault_markers_lost": 1, "expected_markers": [1], "restored_markers": [1],
                        "method": "pg_dump -Fc y pg_restore en base separada"},
        }
    finally:
        stop_api()
        for data in (standby, primary):
            if (data / "postmaster.pid").exists():
                stop_pg(data)


if __name__ == "__main__":
    with tempfile.TemporaryDirectory(prefix="cis-dr-") as work:
        evidence = exercise(Path(work), secrets.token_hex(24))
    print(json.dumps(evidence, ensure_ascii=False, indent=2))

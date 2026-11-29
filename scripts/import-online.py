"""Run from mantis-clone with DATABASE_URL_UNPOOLED and PostgreSQL client on PATH."""
import argparse
import csv
import io
import os
from pathlib import Path
import shutil
import sqlite3
import subprocess
from urllib.parse import urlsplit

from legacy_source import resolve_mdb_path

ROOT = Path(__file__).resolve().parents[1]


def pg_env():
    from urllib.parse import unquote
    url = urlsplit(os.environ['DATABASE_URL_UNPOOLED'])
    return dict(os.environ, PGHOST=url.hostname, PGPORT=str(url.port or 5432),
                PGUSER=unquote(url.username), PGPASSWORD=unquote(url.password),
                PGDATABASE=url.path.lstrip('/'), PGSSLMODE='require')

def import_players(mdb_path):
    tools = ROOT.parent / 'mantis-old/.mdbtools-local/extracted'
    export = tools / 'usr/bin/mdb-export'
    env = dict(os.environ, LD_LIBRARY_PATH=':'.join(str(tools / p) for p in
        ('usr/lib/x86_64-linux-gnu', 'lib/x86_64-linux-gnu')))
    binary = export if export.exists() else 'mdb-export'
    if binary == 'mdb-export' and not shutil.which(binary):
        raise RuntimeError("mdb-export unavailable; install mdbtools")
    raw = subprocess.check_output([str(binary), str(mdb_path), 'Player'], env=env, text=True)
    legacy = list(csv.DictReader(io.StringIO(raw)))
    staging = io.StringIO()
    writer = csv.writer(staging)
    with sqlite3.connect(Path('prisma/dev.db').resolve().as_uri() + '?mode=ro', uri=True) as db:
        for player in legacy:
            code = player['PlayerID'].strip()
            matches = db.execute('SELECT id,udeId,legacyUdeId FROM Player WHERE lower(udeId)=lower(?) OR lower(legacyUdeId)=lower(?)',(code,code)).fetchall()
            if len(matches) != 1:
                raise ValueError('Corrispondenza legacy ambigua o assente')
            writer.writerow([*matches[0],player['NameFirst'].strip(),player['NameLast'].strip()])
    if len(legacy) != 373:
        raise ValueError('Archivio diverso dal lotto verificato')
    sql = """BEGIN;
CREATE TEMP TABLE staged(id text PRIMARY KEY, ude text UNIQUE, alias text, first text, last text);
COPY staged FROM STDIN CSV;
""" + staging.getvalue() + """\\.
INSERT INTO "Player"(id,"udeId","legacyUdeId","firstName","lastName","updatedAt")
SELECT id,ude,alias,first,last,now() FROM staged ON CONFLICT(id) DO NOTHING;
DO $$ BEGIN IF EXISTS (SELECT FROM staged s LEFT JOIN "Player" p ON p.id=s.id
WHERE p.id IS NULL OR p."udeId" IS DISTINCT FROM s.ude OR p."legacyUdeId" IS DISTINCT FROM s.alias)
THEN RAISE EXCEPTION 'Riconciliazione fallita'; END IF; END $$;
COMMIT;
"""
    result = subprocess.run(['psql','-X','-v','ON_ERROR_STOP=1'],input=sql,text=True,env=pg_env(),capture_output=True)
    if result.returncode:
        raise RuntimeError('Importazione annullata')
    print(next(line for line in result.stdout.splitlines() if line.startswith('INSERT ')))

if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--mdb', type=Path)
    args = parser.parse_args()
    import_players(resolve_mdb_path(args.mdb, ROOT))

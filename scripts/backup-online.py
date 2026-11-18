"""Back up Mantis PostgreSQL to a new, owner-only local file."""
import argparse
import os
import subprocess
from pathlib import Path
from urllib.parse import unquote, urlsplit

parser = argparse.ArgumentParser()
parser.add_argument('file', type=Path)
args = parser.parse_args()
url = urlsplit(os.environ['DATABASE_URL_UNPOOLED'])
env = dict(os.environ, PGHOST=url.hostname, PGPORT=str(url.port or 5432),
           PGUSER=unquote(url.username), PGPASSWORD=unquote(url.password),
           PGDATABASE=url.path.lstrip('/'), PGSSLMODE='require')
os.umask(0o077)
with args.file.open('xb') as output:
    try:
        subprocess.run(['pg_dump','-Fc','--no-owner','--no-acl'], env=env,
                       stdout=output,check=True)
    except BaseException:
        args.file.unlink()
        raise

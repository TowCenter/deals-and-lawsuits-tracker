"""Collect public robots files once per HTTPS host. Use a new cache directory per snapshot."""
import csv
import json
import re
import subprocess
import sys
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone
from pathlib import Path
from urllib.parse import urlsplit

cache = Path(sys.argv[1])
cache.mkdir(exist_ok=True)
hosts = {urlsplit(row['url']).hostname for row in csv.DictReader((cache/'palsites.csv').open())}
extra = Path(__file__).with_name('domains.json')
if extra.exists():
    hosts.update(json.loads(extra.read_text()).values())

def collect(host):
    if not re.fullmatch(r'[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}', host):
        raise ValueError(host)
    dest = cache / (host + '.json')
    if dest.exists() and json.loads(dest.read_text())['error'] not in (28, 92):
        return
    args = [
        'curl', '--http1.1', '-sL', '--proto', '=https', '--max-redirs', '5', '--max-time', '18',
        '--max-filesize', '2097152', '--compressed', '-A', 'TowCenter-RobotsResearch/1.0',
        '-w', '\n%{http_code} %{url_effective}', 'https://' + host + '/robots.txt'
    ]
    result = subprocess.run(args, stdout=subprocess.PIPE)
    if result.returncode in (28, 92):
        args.remove('--http1.1')
        args[args.index('--max-time')+1] = '50'
        result = subprocess.run(args, stdout=subprocess.PIPE)
    body, _, meta = result.stdout.rpartition(b'\n')
    code, _, url = meta.decode(errors='replace').partition(' ')
    dest.write_text(json.dumps(dict(code=int(code or 0), error=result.returncode,
        at=datetime.now(timezone.utc).isoformat(timespec='seconds'), url=url,
        body=body.decode('utf-8-sig', errors='replace'))))

with ThreadPoolExecutor(12) as pool:
    list(pool.map(collect, sorted(hosts)))

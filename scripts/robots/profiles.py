"""Build sampler metadata from the same tracker and Palewire inputs as data.json."""
import csv
import json
import sys
from collections import defaultdict
from pathlib import Path

cache = Path(sys.argv[1])
folder = Path(__file__).resolve().parents[2] / 'demo-app/src/routes/robots'
rows = json.loads((folder / 'data.json').read_text())['rows']
bundles = {r['twitter']: set(r['bundle'].split('|')) for r in csv.DictReader((cache / 'palsites.csv').open())}
parents = defaultdict(set)
children = set()
for record in json.loads((cache / 'deals.json').read_text()):
    for match in record.get('parent_child_matches') or []:
        path = match.get('lineage') or []
        for parent, child in zip(path, path[1:]):
            # Association membership is not ownership.
            if parent in {'Digital News Publishers Association','Alternative Newsweekly Foundation'} or parent == child:
                continue
            parents[child].add(parent)
            children.add(parent)

def root(name, seen):
    if name in seen or not parents[name]:
        return name
    return min(root(p, seen | {name}) for p in parents[name])

owners = {}
specialist = []
for r in rows:
    name = r['name']
    tags = bundles.get(r.get('site', {}).get('handle'), set())
    if tags & {'sports','satire','chess','aviation','entertainment'}:
        specialist.append(name)
    owner = next((root(n,set()) for n in [name,*r['names']] if parents[n] or n in children), None)
    if 'gannett' in tags:
        owner = 'USA Today Co.'
    elif 'mcclatchy' in tags:
        owner = 'McClatchy'
    if owner:
        owners[name] = owner
(folder / 'profiles.json').write_text(json.dumps(dict(owners=owners,specialist=specialist), ensure_ascii=False, indent=2)+'\n')

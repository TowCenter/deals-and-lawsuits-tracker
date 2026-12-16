"""Compile cached checks. Only publish rule summaries, never arbitrary response bodies."""
import csv
import json
import re
import sys
from pathlib import Path
from urllib.parse import urlsplit


def classify(body):
    if re.search(r'<(?:!doctype|html|body|head)\b', body, re.I):
        return {}
    groups = {}
    agents = []
    started = False
    for line in body.splitlines():
        field, sep, value = line.partition('#')[0].partition(':')
        if not sep:
            continue
        field, value = field.strip().lower(), value.strip()
        if field == 'user-agent':
            if started:
                agents = []
                started = False
            if value:
                agents.append(value.lower())
                groups.setdefault(value.lower(), set())
        elif field in ('allow', 'disallow') and agents:
            started = True
            if value.startswith(('/', '*')):
                for agent in agents:
                    groups[agent].add((field, value))

    def status(rules):
        allow = {path for field, path in rules if field == 'allow'}
        deny = {path for field, path in rules if field == 'disallow'} - allow
        root = {'/', '/*', '*', '/*$', '*$'}
        if allow & root:
            deny -= root
        if deny & root and not allow:
            return 'Blocked'
        return 'Partial' if deny else 'Open'

    return {key: status(rules) for key, rules in groups.items()}


def summarize(record, bots):
    code = record['code']
    result = {k: record[k] for k in ['at', 'code', 'url', 'error']}
    if record['error']:
        result['issue'] = 'Timed out' if record['error'] == 28 else 'Fetch failed'
    elif code in (404, 410):
        result['issue'] = 'Missing'
    elif code != 200:
        result['issue'] = 'HTTP error'
    elif not urlsplit(record['url']).path.lower().endswith('/robots.txt'):
        result['issue'] = 'Redirect'
    else:
        rules = classify(record['body'])
        if not rules:
            result['issue'] = 'Unreadable'
        else:
            result['rules'] = {bot: rules[bot.lower()] for bot in ['*', *bots] if bot.lower() in rules}
    return result


if __name__ == '__main__':
    cache = Path(sys.argv[1])
    sites = [dict(name=row['name'], host=urlsplit(row['url']).hostname, handle=row['twitter'],
                  country=row['country']) for row in csv.DictReader((cache/'palsites.csv').open())]
    agents = re.findall(r'^User-agent: (.+)$', (cache/'bots.txt').read_text(), re.M)
    bots = list({bot.lower(): bot for bot in [*agents, 'Bingbot', 'Googlebot', 'Grok'] if bot != '*'}.values())
    hosts = {site['host'] for site in sites} | set(json.loads(Path(__file__).with_name('domains.json').read_text()).values())
    checks = {host: summarize(json.loads((cache/(host+'.json')).read_text()), bots) for host in sorted(hosts)}
    assert sites and 'GPTBot' in bots
    (cache/'summary.json').write_text(json.dumps(dict(sites=sites, checks=checks, bots=bots)))

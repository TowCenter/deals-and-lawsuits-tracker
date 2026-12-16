import fs from 'node:fs';
import { normalizeData } from '../../src/lib/trackerData.js';

const read = file => JSON.parse(fs.readFileSync(file, 'utf8'));
const cache = process.argv[2];
const { sites, checks, bots } = read(cache + '/summary.json');
const domains = read(new URL('./domains.json', import.meta.url));
const records = normalizeData(read(cache + '/deals.json'));
const key = name => name.toLowerCase().replace(/^the /, '').replace(/[^\p{L}\p{N}]/gu, '');
const byName = new Map();
for (const record of records) {
    const named = new Set([...record.named_organizations, ...record.grantees]);
    const participants = new Set([...record.publishers, ...record.affected_publications]);
    for (const name of participants) {
        // Keep distinct publications and parent companies with similar names apart.
        const id = ['The Star-News', 'The Daily Press'].includes(name) ? name : key(name) || name;
        if (!byName.has(id)) byName.set(id, { name, names: [], direct: [], affected: [] });
        const row = byName.get(id);
        if (!row.names.includes(name)) row.names.push(name);
        const roles = named.has(name) ? row.direct : row.affected;
        for (const type of record.interaction) {
            if (!roles.includes(type)) roles.push(type);
            if (type !== 'Deal' && type !== 'Lawsuit') continue;
            row.companies ??= {};
            for (const company of record.platform) {
                const links = row.companies[company] ??= {};
                if (!links[type] || named.has(name)) links[type] = named.has(name) ? 'Named' : 'Affected';
            }
        }
    }
}
const rows = [...byName.values()];
const used = new Set();
// Separate products can share a host with the flagship. Prefer a name match.
for (const row of rows) {
    const manual = row.names.map(name => domains[name]).find(Boolean);
    const candidates = sites.filter(s => key(s.name) === key(row.name) && (!manual || manual === s.host));
    row.host = manual || (candidates.length === 1 ? candidates[0].host : '');
    if (row.host) row.match = manual ? 'Mapped domain' : 'Name match';
    if (candidates.length === 1) {
        row.site = candidates[0];
        used.add(row.site);
    }
}
for (const site of sites) {
    if (used.has(site)) continue;
    const candidates = rows.filter(row => !row.site && row.host === site.host);
    // Avoid assigning a directory's flagship to one of its sections.
    const primary = { nymag: 'New York Magazine', dwnews: 'Deutsche Welle' };
    const exact = candidates.find(row => row.name === primary[site.handle]);
    const row = exact || (candidates.length === 1 && !usedHasHost(site.host) ? candidates[0] : null);
    if (row) {
        row.site = site;
        used.add(site);
    } else {
        rows.push({name: site.name, names: [], site, host: site.host, direct: [], affected: [], match: 'Palewire'});
    }
}
function usedHasHost(host) {
    return [...used].some(s => s.host === host);
}
rows.sort((a,b) => a.name.localeCompare(b.name, 'en'));
const snapshot = { rows, checks, bots };
fs.writeFileSync(new URL('../../demo-app/src/routes/robots/data.json', import.meta.url), JSON.stringify(snapshot));
console.log({rows: rows.length, matched: used.size, sites: sites.length, hosts: Object.keys(checks).length, bots: bots.length});

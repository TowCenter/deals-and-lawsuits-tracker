export function policy(check, bot) {
    if (!check) return ['Unmapped', ''];
    if (check.issue) return [check.issue === 'Missing' ? 'Missing' : 'Unknown', check.issue];
    if (Object.hasOwn(check.rules, bot)) return [check.rules[bot], 'Named'];
    if (check.rules['*']) return [check.rules['*'], 'General'];
    return ['Open', 'No match'];
}

export function role(row, kind) {
    if (row.direct.includes(kind)) return 'Named';
    if (row.affected.includes(kind)) return 'Affected';
    return '';
}

export function matches(row, check, {search, source, deal, lawsuit, direct, filters}) {
    if (search && ![row.name, row.host, row.site?.name, ...row.names].join(' ').toLowerCase().includes(search.trim().toLowerCase())) return false;
    if (source === 'Tracker' && !row.names.length) return false;
    if (source === 'Both' && !(row.names.length && row.site)) return false;
    if (source === 'Palewire only' && row.names.length) return false;
    for (const [kind, choice] of [['Deal', deal], ['Lawsuit', lawsuit]]) {
        if (!choice) continue;
        const [answer, company] = choice.split(':');
        const linked = company ? row.companies?.[company]?.[kind] : role(row, kind);
        if ((answer === 'Yes') !== (direct ? linked === 'Named' : !!linked)) return false;
    }
    return filters.every(({bot, status, named}) => {
        const [value, basis] = policy(check, bot);
        return (!named || basis === 'Named') && (!status || value === status ||
            (status === 'Readable' && !!check?.rules));
    });
}

export function sampleCsv(rows, checks, bots) {
    const header = ['Publisher','Tracker names','Palewire name','Palewire ID','Domain','Mapping','Deal','Lawsuit',
        'Deal companies','Lawsuit companies','Named in','Affected by','Checked UTC','HTTP','Fetch issue','Final URL',...bots.flatMap(b => [b,b+' basis'])];
    const lines = [header, ...rows.map(r => {
        const check = checks[r.host];
        return [r.name, r.names.join(' | '), r.site?.name, r.site?.handle, r.host, r.match, role(r,'Deal'), role(r,'Lawsuit'),
            ...['Deal','Lawsuit'].map(type=>Object.entries(r.companies || {}).filter(([,v])=>v[type])
                .map(([c,v])=>c+' ('+v[type]+')').join(' | ')),
            r.direct.join(' | '), r.affected.join(' | '), check?.at, check?.code, check?.issue, check?.url,
            ...bots.flatMap(b => policy(check,b))];
    })];
    return csvText(lines);
}

export function csvText(lines) {
    const quote = value => '"' + String(value ?? '').replace(/^[=+@-]/, "'$&").replaceAll('"', '""') + '"';
    return '\uFEFF' + lines.map(line => line.map(quote).join(',')).join('\r\n');
}

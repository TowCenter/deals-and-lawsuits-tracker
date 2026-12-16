import originalTable from './original.json' with {type:'json'};
import {relationshipGroup,ownerOf} from './company.js';
import { policy, csvText } from './sample.js';

export const groups = ['Deal only','Lawsuit only','Both','Neither'];
export const statuses = ['Blocked','Partial','Open'];
const aliases = {'CBC':'CBC.ca','Seattle Times':'The Seattle Times','TIME':'TIME Magazine'};
const reference = new Map();
for (const [platform, publication, ...values] of originalTable.slice(1)) {
    const key = aliases[publication] ?? publication;
    if (!reference.has(key)) reference.set(key,{publication, records:new Map()});
    reference.get(key).records.set(platform,values);
}
export const priorRecord = (row,platform) => reference.get(row.name)?.records.get(platform);
export const original = [...reference.keys()];
export const publicationName = row => reference.get(row.name)?.publication ?? row.name;
export const originalCsv = () => csvText(originalTable);
export const startingSample = rows => original.map(name=>rows.find(row=>row.name===name)).filter(Boolean);

// Product variants share the tracker company. Only list tokens checked in this snapshot.
export const platforms = [
    ['OpenAI','OpenAI',['OAI-SearchBot','ChatGPT-User']],
    ['Perplexity','Perplexity',['PerplexityBot','Perplexity-User']],
    ['Perplexity Pro','Perplexity',['PerplexityBot','Perplexity-User']],
    ['DeepSeek','DeepSeek',['DeepSeekBot']],
    ['Copilot','Microsoft',['Bingbot']],
    ['Grok','xAI',['Grok']],
    ['Grok3','xAI',['Grok']],
    ['Gemini','Google',['Google-Extended','Gemini-Deep-Research','Googlebot']],
    ['Anthropic','Anthropic',['Claude-SearchBot','Claude-User','anthropic-ai','Claude-Web','Claude-Agent','ClaudeBot']],
    ['Meta','Meta',['Meta-ExternalAgent','Meta-ExternalFetcher','meta-webindexer']]
];

export function affiliation(row,company='',direct=false) {
    return relationshipGroup(row,company,company,direct);
}

export function platformCsv(list,checks,direct,company,bot,suitCompany=company) {
    const header = [...originalTable[0],'Current tracker affiliation','Current blocked tokens',
        'Partial restrictions','Tokens checked','Host','Checked UTC','Deal company','Lawsuit company','Sampling group','Crawler company',
        'Sampling crawler','Sampling status','Party scope'];
    return csvText([header,...list.flatMap(row=>platforms.map(([product,owner,tokens])=>{
        const check = checks[row.host];
        const status = token => policy(check,token)[0];
        const names = state => tokens.filter(t=>status(t)===state).join(', ');
        const prior = reference.get(row.name)?.records.get(product) ?? ['','','',''];
        return [product,publicationName(row),...prior,affiliation(row,owner,direct),
            check?.rules ? names('Blocked') : status(bot),names('Partial'),tokens.join(', '),
            row.host,check?.at,company || 'All',suitCompany || 'All',relationshipGroup(row,company,suitCompany,direct),ownerOf(bot),bot,status(bot),
            direct?'Named only':'Named and affected'];
    }))]);
}

function shuffle(list) {
    for (let i=list.length-1;i>0;i--) {
        const j=Math.floor(Math.random()*(i+1));
        [list[i],list[j]]=[list[j],list[i]];
    }
    return list;
}

// Fill the least represented available affiliation, then its least represented
// crawler status. Pinned publications count toward both quotas.
export function balanced(pool, pins, target, group, status) {
    const chosen=[...pins];
    const used=new Set(pins.map(r=>r.host));
    const cells=shuffle(groups.flatMap(g=>statuses.map(s=>({g,s,count:0,items:[]}))));
    const totals=Object.fromEntries(groups.map(g=>[g,0]));
    const byStatus=Object.fromEntries(statuses.map(s=>[s,0]));
    function record(row) {
        const g=group(row), s=status(row);
        totals[g]++;
        const cell=cells.find(c=>c.g===g && c.s===s);
        if (cell) {cell.count++;byStatus[s]++;}
    }
    pins.forEach(record);
    for (const row of shuffle([...pool])) {
        if (!row.host || used.has(row.host)) continue;
        const g=group(row), s=status(row);
        cells.find(c=>c.g===g && c.s===s)?.items.push(row);
    }
    while (chosen.length<target) {
        const cell=cells.filter(c=>c.items.length).sort((a,b)=>
            totals[a.g]-totals[b.g] || a.count-b.count || byStatus[a.s]-byStatus[b.s])[0];
        if (!cell) break;
        const next=cell.items.pop();
        if (used.has(next.host)) continue;
        used.add(next.host);
        chosen.push(next);
        record(next);
    }
    return chosen;
}

import {link} from './company.js';
import profiles from './profiles.json' with {type:'json'};
import {samplingColumns} from './pivot.js';
import {csvText,policy} from './sample.js';

// Newsroom screen, not a claim that every publication in a directory is news.
const specialist=new Set([...profiles.specialist,'Cooking','Games','The Athletic','Wirecutter','Onion','The Onion','Bon Appetit','Baffler','MSN','Eater','Curbed','Paris Review','London Review of Books','New York Review of Books','Discovery','National Geographic','Pulitzer Center','The Shade Room','AeroTime Hub','Worth Magazine','Sky','Fanatik.ro','Airways','Little Green Footballs','Gawker','Desert Oracle','Oldie','The Strategist','Grub Street','Buzzfeed News']);
const additional=new Set('20 Minuten|Adressavisen|Aftonbladet|Alabama Reflector|Alaska Beacon|ANI|Antara|Arizona Mirror|Arkansas Advocate|Australian Associated Press|Barron’s|Belfast Live|Birmingham Live|Blick|Brisbane Times|Bristol Post|Business Insider|CBC.ca|Daily Montanan|De Telegraaf|Der Standard|Devon Live|Dublin Live|DW English|Edinburgh Live|EFE|GB News|Herald Sun (Australia)|Hong Kong Free Press|ici.radio-canada.ca|Il Sole 24 Ore|Infobae|Kyodo News|La Provence|Les Échos|Liverpool Echo|MarketWatch|MinnPost|Nevada Current|news.com.au|Ouest-France|Radio France|Stateline|The Canadian Press|The Chosun Daily|The Sydney Morning Herald|The Times of London|The Virginian-Pilot|United Press International (UPI)|Yonhap|Deutsche Welle|The New York Times|Associated Press|USA Today|The Globe and Mail|CNN|Philadelphia Tribune|Chicago Tribune|The Wall Street Journal'.split('|'));
export function newsOutlet(r) {
    if(!r.host || specialist.has(r.name)) return false;
    return !!r.site || additional.has(r.name) || /(?: Gazette| Tribune| Herald| Daily News| Sentinel| Chronicle| Observer| Courier| Beacon| Mirror| Times| Daily Press| Journal| News| Post| Democrat| Echo| Leader| Dispatch| Ledger| Reporter| Standard| Independent| Sun)$|^Axios |^K[A-Z]{3}-TV$|^W[A-Z]{3}-TV$/.test(r.name);
}
// Additional common ownership documented by Tribune and reporting on the eight papers.
// https://www.tribpub.com/about-us/
// https://www.washingtonpost.com/technology/2024/04/30/chicago-tribune-open-ai-microsoft-lawsuit/
const alden=new Set(['Chicago Tribune','New York Daily News','The Denver Post','The Orange County Register','The Mercury News','Mercury News','Sun Sentinel (Florida)','Orlando Sentinel','The Pioneer Press','Hartford Courant','Daily Press','The Virginian-Pilot','The Morning Call']);
// https://www.mediahuis.com/en/brands
const mediahuis=new Set(['Independent.ie','Irish Independent','Belfast Telegraph','De Telegraaf','NRC','De Standaard']);
export const parent=r=>mediahuis.has(r.name)?'Mediahuis':alden.has(r.name)?'Alden Global Capital': Object.hasOwn(profiles.owners,r.name)?profiles.owners[r.name]:'';
export const hostKey=r=>r.host||r;
export const family=r=>parent(r)?'parent:'+parent(r):hostKey(r);
export const accessGroups=samplingColumns(true).map(([name,company,bots])=>[
    company==='xAI'?'Grok / Grok3':company==='Perplexity'?'Perplexity / Pro':name,
    company,company==='OpenAI'?[...bots,'GPTBot']:bots
]);
export const accessBots=accessGroups.flatMap(c=>c[2]);
export function accessState(check,bot) {
    const [status,basis]=policy(check,bot);
    return basis==='Named'?status:check?.rules?'Unnamed':'Unknown';
}
// Separate targets for each side. Partial, wildcard and missing rules fill neither.
export function accessValues(check,cells) {
    const values=[];
    accessGroups.forEach(([,company,bots],i)=>{
        for(const bot of bots){
            const status=accessState(check,bot);
            values.push(Number(status==='Blocked'),Number(status==='Open'));
        }
        values.push(cells[i*3+1],cells[i*3+2]);
    });
    values.push(1); // constant coordinate tracks sample size in signed vectors
    return values;
}
export function accessCsv(selected,checks,direct=false) {
    return csvText([['Publication','Host','Recorded parent','Platform','Company','Crawler','Deal','Lawsuit','Named rule','Effective status','Basis','Checked UTC','Robots URL'],
        ...selected.flatMap(r=>accessGroups.flatMap(([platform,company,bots])=>bots.map(bot=>{
            const check=checks[r.host];
            return [r.name,r.host,parent(r),platform,company,bot,link(r,'Deal',company,direct),link(r,'Lawsuit',company,direct),accessState(check,bot),...policy(check,bot),check?.at,check?.url];
        })))]);
}

// Signed coordinates encode each named status separately. Prioritize coverage,
// then favor more opens than blocks for each token and reward open evidence.
const sizes=accessGroups.map(g=>g[2].length);
export function accessCost(diff,extra) {
    const value=i=>diff[i]+(extra?extra[i]:0);
    const n=value(diff.length-1);
    let i=0,score=0;
    for(const size of sizes) {
        for(let j=0;j<size;j++) {
            const blocked=(value(i++)+n)/2;
            const open=(value(i++)+n)/2;
            if(!blocked) score+=3*n*n;
            if(!open) score+=3*n*n;
            score+=n*(2*(n-open)+blocked);
            if(open<=blocked) score+=n*n*1.5;
        }
        for(let j=0;j<2;j++) {
            const count=(value(i++)+n)/2;
            if(!count) score+=n*n*8;
            score+=Math.max(0,count-2)**2*600;
        }
    }
    return score;
}
// Stable 20-outlet preset selected from the December 2026 snapshot. Constrained
// optimization retained each available side and 1–2 examples per recorded
// relationship, favoring open majorities and then open counts over blocks.
const openSample=[
    'Amar Ujala','Asahi Shimbun','Bangor Daily News','Brisbane Times','Deseret News',
    'Epoch Times','Florida Politics','Jornal do Brasil','Las Vegas Sun','Le Monde',
    'Maryland Daily Record','Morning Brew','NRK','Oil City News','Rajasthan Patrika',
    'Sahan Journal','Salon','Tampa Bay Times','The Globe and Mail','The Times of London'
];
// Maximize overlap with the original list while retaining more opens than
// blocks overall, both available rule sides and all available relationship
// categories. Preserve the six returning outlets in their original slots.
const retainedSample=[
    'Amar Ujala','Los Angeles Times','Bangor Daily News','Missouri Independent','Business Insider',
    'Deseret News','Epoch Times','Florida Politics','Jornal do Brasil','The Globe and Mail',
    'Las Vegas Sun','Morning Brew','NRK','USA Today','Oil City News',
    'Rajasthan Patrika','Chicago Tribune','Salon','MIT Technology Review','The Times of London'
];
export function accessPreset(pool,retain=false) {
    const rows=(retain?retainedSample:openSample).map(name=>pool.find(r=>r.name===name));
    if(rows.some(r=>!r) || new Set(rows.map(family)).size!==rows.length ||
        new Set(rows.map(hostKey)).size!==rows.length) return null;
    return rows;
}
export function repeatableRandom() {
    let seed=47;
    return ()=>((seed=seed*16807%2147483647)/2147483647);
}

// Preserve the order of every other original outlet, even if its named rules
// are partial or missing. Only the four open slots use the candidate screen.
export function fourReplacements(originalRows,pool,checks) {
    const replace=new Set(['The Seattle Times','Wisconsin State Journal','Associated Press','CNN']);
    const excluded=originalRows.filter(row=>replace.has(row.name));
    const pins=originalRows.filter(row=>!replace.has(row.name));
    const used=new Set(pins.map(family));
    const hosts=new Set(pins.map(hostKey));
    const ranked=pool.filter(row=>!originalRows.includes(row)).map(row=>{
        const margin=accessBots.reduce((sum,bot)=>{
            const status=accessState(checks[row.host],bot);
            return sum+Number(status==='Open')-Number(status==='Blocked');
        },0);
        return {row,margin};
    }).sort((a,b)=>b.margin-a.margin);
    const choices=[];
    for(const {row} of ranked) {
        if(used.has(family(row)) || hosts.has(hostKey(row))) continue;
        choices.push(row);
        used.add(family(row));
        hosts.add(hostKey(row));
        if(choices.length===excluded.length) break;
    }
    // Put a local newspaper in the Seattle Times slot when available.
    const local=choices.findIndex(r=>r.name==='Las Vegas Sun');
    if(local>0) choices.unshift(...choices.splice(local,1));
    return {excluded,pins,selected:originalRows.map(row=>replace.has(row.name)?choices.shift():row).filter(Boolean)};
}

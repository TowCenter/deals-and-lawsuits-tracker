import {policy, role, csvText} from './sample.js';

// Curated token groups, including product controls and user-triggered agents.
// Keep the full token list available separately for unmapped agents.
export const tokens = {
    OpenAI: ['OAI-SearchBot','ChatGPT-User','GPTBot','OAI-AdsBot','ChatGPT Agent'],
    Perplexity: ['PerplexityBot','Perplexity-User'],
    Google: ['Google-Extended','Gemini-Deep-Research','Googlebot','GoogleOther','Google-CloudVertexBot','Google-NotebookLM','Google-Agent'],
    Microsoft: ['Bingbot','AzureAI-SearchBot'],
    Anthropic: ['ClaudeBot','Claude-SearchBot','Claude-User','Claude-Web','anthropic-ai','Claude-Agent'],
    Meta: ['Meta-ExternalAgent','Meta-ExternalFetcher','meta-webindexer','FacebookBot','facebookexternalhit'],
    DeepSeek: ['DeepSeekBot'],
    xAI: ['Grok','GrokBot','xAI-Grok','Grok Bot'],
    Apple: ['Applebot-Extended','Applebot'],
    Amazon: ['Amazonbot','Amzn-SearchBot','Amzn-User','AmazonBuyForMe'],
    Brave: ['Bravebot'],
    Cohere: ['cohere-ai','cohere-training-data-crawler'],
    'Mistral AI': ['MistralAI-Training','MistralAI-Index','MistralAI-User'],
    'Common Crawl': ['CCBot']
};
export const ownerOf = bot => Object.keys(tokens).find(c=>tokens[c].includes(bot)) || '';
export const product = {Google:'Gemini',Microsoft:'Copilot',xAI:'Grok'};
export const label = c => product[c] ? c+' ('+product[c]+')' : c;

export function link(row,kind,company,direct) {
    const value = company ? row.companies?.[company]?.[kind] : role(row,kind);
    return value && (!direct || value==='Named') ? value : '';
}

export function partners(row,kind,direct=false) {
    return Object.keys(row.companies || {}).filter(c=>link(row,kind,c,direct)).sort();
}

export function relationshipGroup(row,dealCompany,suitCompany,direct) {
    const deal=link(row,'Deal',dealCompany,direct);
    const suit=link(row,'Lawsuit',suitCompany,direct);
    return deal ? (suit ? 'Both' : 'Deal only') : (suit ? 'Lawsuit only' : 'Neither');
}

export function qualifies(row,check,rules,direct) {
    return rules.every(rule=>{
        if (rule.kind==='Robots') {
            const [status,basis]=policy(check,rule.bot);
            return !!check?.rules && (!rule.value || status===rule.value) && (!rule.named || basis==='Named');
        }
        return !rule.value || !!link(row,rule.kind,rule.company,direct)===(rule.value==='Yes');
    });
}

export function companyCsv(list,checks,companies,direct) {
    const header=['Publication','Host','AI company','Deal','Lawsuit','Crawler or control','Status','Rule basis','Checked UTC','Scope'];
    const allCompanies=[...new Set([...companies,...Object.keys(tokens)])];
    return csvText([header,...list.flatMap(row=>allCompanies.flatMap(c=>{
        const agents=tokens[c] || [''];
        return agents.map(bot=>[row.name,row.host,c,link(row,'Deal',c,direct),link(row,'Lawsuit',c,direct),
            bot,...(bot ? policy(checks[row.host],bot) : ['No mapped token','']),checks[row.host]?.at,
            direct?'Named only':'Named and affected']);
    }))]);
}

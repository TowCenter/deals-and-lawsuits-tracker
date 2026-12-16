import {platforms,priorRecord,publicationName} from './balance.js';
import {link} from './company.js';
import {policy,csvText} from './sample.js';

const six=['Anthropic','Copilot','Gemini','Meta','OpenAI','Perplexity Pro'];
export const pivotPlatforms=[...six,'Grok3','DeepSeek','Grok','Perplexity'].map(name=>platforms.find(p=>p[0]===name));
export const focusBots=[...new Set(pivotPlatforms.flatMap(p=>p[2]).filter(b=>b!=='DeepSeekBot'))];
export const metrics=['Robots.txt','Lawsuits','Deals'];
const sum = values=>values.reduce((a,b)=>a+(b??0),0);
const clean = value=>value.split(',').map(t=>t.trim()).filter(Boolean);

export function pivotCell(row,[platform,company,bots],metric,source,checks,direct,chosen) {
    const prior=priorRecord(row,platform);
    if (source==='original') {
        if (!prior) return [null,'Outside original sample'];
        if (metric==='Robots.txt') {
            if (prior[3].includes('[crawler unknown]')) return [null,'Crawler unknown'];
            const names=clean(prior[3]);
            return [Number(names.length>0),names.join(', ') || 'No crawler listed'];
        }
        return [Number(prior[2]===(metric==='Deals'?'Partnership':'Lawsuit')),prior[2]];
    }
    if (metric!=='Robots.txt') {
        const role=link(row,metric==='Deals'?'Deal':'Lawsuit',company,direct);
        return [Number(!!role),role || 'No tracker match'];
    }
    const check=checks[row.host];
    if (!check?.rules) return [null,check?.issue || 'No domain'];
    const active=bots.filter(b=>chosen.includes(b));
    if (!active.length) return [null,'No crawler selected'];
    const details=active.map(b=>[b,...policy(check,b)]);
    return [Number(details.some(([,s])=>s==='Blocked')),details.map(([b,s,basis])=>b+' · '+s+' ('+basis+')').join(' / ')];
}

export function pivot(list,columns,metric,source,checks,direct=false,chosen=focusBots) {
    const entries=[...list].sort((a,b)=>publicationName(a).localeCompare(publicationName(b),'en')).map(row=>{
        const cells=columns.map(col=>pivotCell(row,col,metric,source,checks,direct,chosen));
        return {row,cells,total:sum(cells.map(c=>c[0]))};
    });
    const totals=columns.map((_,i)=>sum(entries.map(e=>e.cells[i][0])));
    return {metric,entries,totals,grand:sum(totals)};
}

export function pivotCsv(table,columns) {
    return csvText([['Publication',...columns.map(c=>c[0]),'Grand Total'],
        ...table.entries.map(e=>[publicationName(e.row),...e.cells.map(c=>c[0]),e.total]),
        ['Grand Total',...table.totals,table.grand]]);
}

// Keep the same column order for the grid, swap preview, and export.
export const measures = [
    ['Robots','Robots.txt'], ['Deal','Deals'], ['Lawsuit','Lawsuits']
];

export function platformRow(row,columns,source,checks,direct,chosen=focusBots) {
    const origin=source==='original' && priorRecord(row,'OpenAI') ? 'original' : 'current';
    const cells=columns.flatMap(column=>measures.map(([,metric])=>
        pivotCell(row,column,metric,origin,checks,direct,chosen)));
    return {row,origin,cells};
}

export function combinedCsv(entries,columns) {
    const header=columns.flatMap(c=>measures.map(([name])=>c[0]+' '+name));
    return csvText([['Publication','Host','Data',...header],
        ...entries.map(({row,origin,cells})=>[publicationName(row),row.host,origin,...cells.map(c=>c[0])]),
        ['Grand Total','','',...header.map((_,i)=>sum(entries.map(e=>e.cells[i][0])))]]);
}

export function differences(before,after,columns) {
    const marks=['No','Yes'];
    return before.cells.flatMap(([value],i)=>{
        const next=after.cells[i][0];
        if (value===next) return [];
        return [columns[Math.floor(i/3)][0]+' '+measures[i%3][0]+' '+(marks[value]??'—')+' → '+(marks[next]??'—')];
    });
}

// Product variants share a company and the same current rules. Give each
// company one vote, while retaining separate product columns in the table.
export function samplingColumns(extended) {
    const columns=pivotPlatforms.slice(0,extended?10:6);
    return columns.filter((column,i)=>columns.findIndex(c=>c[1]===column[1])===i);
}

// A total counts checks only. Unknowns and no-match cells contribute zero.
export function replacementTotals(totals,before,after) {
    return totals.map((n,i)=>n-Number(before?.cells[i][0]===1)+Number(after?.cells[i][0]===1));
}

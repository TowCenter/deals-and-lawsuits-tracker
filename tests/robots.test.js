import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {policy, matches, sampleCsv} from '../demo-app/src/routes/robots/sample.js';

const data = JSON.parse(readFileSync(new URL('../demo-app/src/routes/robots/data.json',import.meta.url)));

test('directory IDs are unique and every assigned host has a check', () => {
    const ids = data.rows.flatMap(r => r.site ? [r.site.handle] : []);
    assert.equal(ids.length,new Set(ids).size);
    assert.ok(ids.length>1000);
    assert.ok(data.rows.every(r=>!r.host || data.checks[r.host]));
    assert.ok(data.bots.includes('GPTBot'));
    assert.equal(data.rows.find(r=>r.name==='Intelligencer').host,'nymag.com');
});

test('named rules supersede general rules and failures never produce open results', () => {
    const check = {rules:{'*':'Partial',GPTBot:'Blocked'}};
    assert.deepEqual(policy(check,'GPTBot'),['Blocked','Named']);
    assert.deepEqual(policy(check,'ClaudeBot'),['Partial','General']);
    assert.deepEqual(policy({rules:{}},'GPTBot'),['Open','No match']);
    assert.equal(policy({issue:'HTTP error'},'GPTBot')[0],'Unknown');
    assert.equal(policy(undefined,'GPTBot')[0],'Unmapped');
});

test('combine ownership scope, deal, lawsuit and several crawler conditions', () => {
    const r = {name:'A, B',names:['A, B'],direct:['Deal'],affected:['Lawsuit'],host:'example.org'};
    const check = {rules:{GPTBot:'Blocked','*':'Partial'}};
    const q = {deal:'Yes',lawsuit:'Yes',filters:[{bot:'GPTBot',status:'Blocked',named:true},{bot:'ClaudeBot',status:'Partial'}]};
    assert.ok(matches(r,check,q));
    assert.ok(!matches(r,check,{...q,direct:true}));
    q.filters[1].named=true;
    assert.ok(!matches(r,check,q));
    const csv = sampleCsv([r],{'example.org':check},['GPTBot','ClaudeBot']);
    assert.match(csv,/"A, B"/);
    assert.match(csv,/"Blocked","Named","Partial","General"/);
});

import {affiliation,balanced,groups,original,platformCsv,statuses} from '../demo-app/src/routes/robots/balance.js';
const pool=data.rows.filter(r=>r.site && data.checks[r.host]?.rules);
const status=r=>policy(data.checks[r.host],'GPTBot')[0];
const group=r=>affiliation(r);

test('draw 20 unique hosts with five per relationship and spread available statuses',()=>{
    const pins=[pool[0]];
    const list=balanced(pool,pins,20,group,status);
    assert.equal(new Set(list.map(r=>r.host)).size,20);
    assert.ok(list.includes(pins[0]));
    for(const g of groups){
        const part=list.filter(r=>group(r)===g);
        assert.equal(part.length,5);
        const counts=statuses.filter(s=>pool.some(r=>group(r)===g && status(r)===s))
            .map(s=>part.filter(r=>status(r)===s).length);
        assert.ok(Math.max(...counts)-Math.min(...counts)<=1);
    }
});

test('short groups redistribute without duplicates, including pins outside the pool',()=>{
    const available=pool.filter(r=>group(r)==='Neither').slice(0,12);
    const small=[...available,available[0]];
    assert.equal(balanced(small,[pool.at(-1)],9,group,status).length,9);
    assert.equal(balanced(small,[],30,group,status).length,new Set(available.map(r=>r.host)).size);
});

test('original sample resolves to 20 publications and 200 platform observations',()=>{
    const list=original.map(n=>data.rows.find(r=>r.name===n));
    assert.equal(new Set(list.map(r=>r.host)).size,20);
    assert.equal(platformCsv(list,data.checks,false,'','GPTBot').split('\r\n').length,201);
    const row={companies:{OpenAI:{Deal:'Named',Lawsuit:'Affected'}}};
    assert.equal(affiliation(row,'OpenAI'),'Both');
    assert.equal(affiliation(row,'OpenAI',true),'Deal only');
    assert.equal(affiliation(row,'Microsoft'),'Neither');
});

import {startingSample,originalCsv,publicationName} from '../demo-app/src/routes/robots/balance.js';
test('initial selection and platform export preserve supplied names, order and original values',()=>{
    const start=startingSample(data.rows);
    const names=start.map(publicationName);
    assert.equal(names[0],'CBC');
    assert.equal(names[8],'Seattle Times');
    assert.equal(names[12],'TIME');
    assert.equal(names.at(-1),'Wisconsin State Journal');
    const lines=platformCsv(start,data.checks,false,'','GPTBot').split('\r\n');
    const source=originalCsv().split('\r\n');
    assert.equal(source.length,201);
    assert.equal(lines.length,source.length);
    source.forEach((line,index)=>assert.ok(lines[index].startsWith(line+',')));
});

import {companyCsv,partners,qualifies,relationshipGroup,tokens} from '../demo-app/src/routes/robots/company.js';
test('company conditions combine across companies without carrying a deal or suit to another company',()=>{
    const row=data.rows.find(r=>r.name==='CNN');
    const check=data.checks[row.host];
    const rules=[{kind:'Deal',company:'Google',value:'Yes'},{kind:'Lawsuit',company:'Perplexity',value:'Yes'},
        {kind:'Robots',bot:'GPTBot',value:'Blocked',named:true}];
    assert.ok(qualifies(row,check,rules,false));
    assert.equal(relationshipGroup(row,'Google','Perplexity',false),'Both');
    assert.ok(!qualifies(row,check,[...rules,{kind:'Deal',company:'Perplexity',value:'Yes'}],false));
    assert.ok(!partners(row,'Deal',false).includes('Perplexity'));
    assert.ok(qualifies(row,check,[...rules,{kind:'Deal',company:'Perplexity',value:'No'}],false));
});
test('CBC OpenAI rules and tracker role appear together in company CSV',()=>{
    const cbc=startingSample(data.rows)[0];
    const csv=companyCsv([cbc],data.checks,['OpenAI'],false);
    for(const bot of ['GPTBot','ChatGPT-User','OAI-SearchBot']){
        assert.ok(csv.includes('"OpenAI","","Affected","'+bot+'","Blocked","Named"'));
    }
    assert.ok(Object.values(tokens).flat().every(t=>data.bots.includes(t)||t==='Bingbot'));
});

import {metrics,pivot,pivotPlatforms,focusBots,pivotCsv} from '../demo-app/src/routes/robots/pivot.js';
test('three original pivots reproduce the six-platform counts, one per publication and platform',()=>{
    const six=pivotPlatforms.slice(0,6);
    const expected=[[14,1,12,12,10,14],[1,2,1,0,6,3],[1,2,3,3,4,5]];
    for (const [i,m] of metrics.entries()){
        const table=pivot(startingSample(data.rows),six,m,'original',data.checks);
        assert.deepEqual(table.totals,expected[i]);
        assert.equal(table.grand,[63,13,18][i]);
        assert.equal(pivotCsv(table,six).split('\r\n').length,22);
    }
});
test('current pivot counts two blocked OpenAI tokens once, keeps unknowns blank and separates Copilot',()=>{
    assert.equal(focusBots.length,18);
    assert.ok(focusBots.every(t=>data.bots.includes(t)));
    const cbc=startingSample(data.rows)[0];
    const table=pivot([cbc],pivotPlatforms,'Robots.txt','current',data.checks);
    assert.equal(table.entries[0].cells[4][0],1);
    assert.equal(table.entries[0].cells[1][0],0);
    assert.equal(table.entries[0].cells[7][0],null);
    assert.equal(pivot([cbc],pivotPlatforms,'Robots.txt','current',{}).entries[0].cells[4][0],null);
});

import {platformRow,combinedCsv,differences} from '../demo-app/src/routes/robots/pivot.js';
test('swap updates just one publication with current data and preserves platform triples',()=>{
    const sample=startingSample(data.rows);
    const columns=pivotPlatforms.slice(0,6);
    const toEntry=row=>platformRow(row,columns,'original',data.checks,false);
    const before=sample.map(toEntry);
    const after=sample.map((row,i)=>toEntry(i===3?pool.find(r=>!sample.includes(r)):row));
    assert.equal(after[3].origin,'current');
    assert.equal(before[3].origin,'original');
    assert.deepEqual(before[0].cells.slice(12,15).map(c=>c[0]),[1,0,1]);
    assert.deepEqual(before.filter((_,i)=>i!==3),after.filter((_,i)=>i!==3));
    assert.equal(differences(before[3],after[3],columns).length,before[3].cells.filter((c,i)=>c[0]!==after[3].cells[i][0]).length);
    const csv=combinedCsv(after,columns);
    assert.match(csv,/"OpenAI Robots","OpenAI Deal","OpenAI Lawsuit"/);
    assert.equal(csv.split('\r\n').length,22);
});

import {balancePlatforms} from '../demo-app/src/routes/robots/platformBalance.js';
import {samplingColumns} from '../demo-app/src/routes/robots/pivot.js';
test('balance all six columns for two companies while honoring an out-of-pool pin and distinct hosts',()=>{
    const rows=['000111','111000','101010','010101','000000','111111'].map((s,i)=>({host:'host'+i,values:Array.from(s,Number)}));
    const pin=rows[0];
    const sample=balancePlatforms([...rows.slice(1),{...rows[1],host:pin.host}],[pin],4,r=>r.values);
    assert.ok(sample.includes(pin));
    assert.equal(new Set(sample.map(r=>r.host)).size,4);
    assert.deepEqual(sample.map(r=>r.values).reduce((a,b)=>a.map((v,i)=>v+b[i])),[2,2,2,2,2,2]);
});
test('limited pool, unavailable statuses, pin-only draws and invalid size',()=>{
    const pin={host:'a',values:[null,1,0]};
    const rows=[{host:'b',values:[1,0,1]},{host:'b',values:[0,0,1]}];
    assert.equal(balancePlatforms(rows,[pin],9,r=>r.values).length,2);
    assert.deepEqual(balancePlatforms(rows,[pin],1,r=>r.values),[pin]);
    assert.throws(()=>balancePlatforms(rows,[pin],0,r=>r.values),RangeError);
    assert.equal(samplingColumns(false).length,6);
    assert.equal(new Set(samplingColumns(true).map(c=>c[1])).size,8);
    assert.equal(samplingColumns(true).length,8);
});
test('20-row platform draw improves the original combined imbalance without losing pins',()=>{
    const list=startingSample(data.rows);
    const values=r=>platformRow(r,samplingColumns(false),'original',data.checks,false).cells.map(c=>c[0]);
    const pins=[list[0],list[3]];
    const sample=balancePlatforms(pool,pins,20,values);
    const score=rows=>rows.map(values).reduce((a,b)=>a.map((v,i)=>v+b[i])).reduce((s,v)=>s+(v-10)**2,0);
    assert.equal(sample.length,20);
    assert.ok(pins.every(p=>sample.includes(p)));
    assert.ok(score(sample)<score(list));
});

import {replacementTotals} from '../demo-app/src/routes/robots/pivot.js';
test('preview agrees with totals after one replacement without changing the original sample',()=>{
    for(const columns of [pivotPlatforms.slice(0,6),pivotPlatforms]){
        const rows=startingSample(data.rows);
        const entry=r=>platformRow(r,columns,'original',data.checks,false);
        const entries=rows.map(entry);
        const count=list=>list[0].cells.map((_,i)=>list.filter(e=>e.cells[i][0]===1).length);
        const totals=count(entries);
        const next=entry(pool.find(r=>!rows.includes(r)));
        const proposed=replacementTotals(totals,entries[0],next);
        assert.deepEqual(proposed,count([next,...entries.slice(1)]));
        assert.deepEqual(totals,count(entries));
        assert.deepEqual(replacementTotals(totals,next,next),totals);
    }
});

test('directory filters use the requested company and party scope independently for each relationship',()=>{
    const cnn=data.rows.find(r=>r.name==='CNN');
    const cbc=data.rows.find(r=>r.name==='CBC.ca');
    const search=(row,deal,lawsuit,direct=false)=>matches(row,data.checks[row.host],{deal,lawsuit,direct,filters:[]});
    assert.ok(search(cnn,'Yes:Google','Yes:Perplexity'));
    assert.ok(!search(cnn,'Yes:Perplexity','Yes:Google'));
    assert.ok(search(cnn,'No:Perplexity','Yes:Perplexity'));
    assert.ok(!search(cnn,'No:Google','Yes:Perplexity'));
    assert.ok(search(cbc,'No','Yes:OpenAI'));
    assert.ok(!search(cbc,'No','Yes:OpenAI',true));
    assert.ok(search(cbc,'','No:OpenAI',true));
});

test('adding a publication previews only its checks, preserving previous rows and unknowns',()=>{
    const columns=pivotPlatforms.slice(0,6);
    const values=r=>platformRow(r,columns,'original',data.checks,false);
    const entries=startingSample(data.rows).map(values);
    const counts=list=>list[0].cells.map((_,i)=>list.filter(e=>e.cells[i][0]===1).length);
    for (const r of [pool[0],data.rows.find(row=>!row.host)]){
        const next=values(r);
        assert.deepEqual(replacementTotals(counts(entries),null,next),counts([...entries,next]));
    }
});

import {rankReplacements} from '../demo-app/src/routes/robots/platformBalance.js';

test('replacement ranking favors whole-sample balance over an identical row',()=>{
    const remaining=[[1,0,0],[1,0,0],[0,1,1]];
    const previous=[1,0,0];
    const best=[0,1,1];
    const partial=[0,0,0];
    const ranked=rankReplacements(remaining,previous,[previous,partial,best],r=>r);
    assert.deepEqual(ranked.map(r=>r.entry),[best,partial,previous]);
    assert.deepEqual(ranked.map(r=>r.improvement),[12,4,0]);
    assert.deepEqual(rankReplacements(remaining,best,[previous],r=>r)[0].improvement,-12);
});

test('replacement ranking prefers known values on ties and accounts for odd samples',()=>{
    const ranked=rankReplacements([[1],[0]],[0],[[null],[1],[0]],r=>r);
    assert.deepEqual(ranked.map(r=>r.entry),[[0],[1],[null]]);
    assert.ok(ranked.every(r=>r.improvement===0));
});

import {suggestSwaps} from '../demo-app/src/routes/robots/platformBalance.js';

test('overall swaps preserve pins, exclude occupied hosts and stop at a single-swap optimum',()=>{
    const row=(host,v)=>({host,v});
    const pinned=row('a',1), spare=row('b',1), blocked=row('a',0), eligible=row('c',0);
    const values=r=>[r.v];
    const selected=[pinned,spare];
    const choices=[blocked,pinned,spare,eligible];
    const {score,swaps}=suggestSwaps(selected,[pinned],choices,values);
    assert.equal(score,4);
    assert.deepEqual(swaps.map(s=>[s.previous,s.row,s.improvement]),[[spare,eligible,4]]);
    assert.deepEqual(suggestSwaps([pinned,eligible],[pinned],choices,values),{score:0,swaps:[]});
    assert.deepEqual(suggestSwaps(selected,selected,choices,values).swaps,[]);
    assert.deepEqual(selected,[pinned,spare]);
});

test('overall swaps rank the best eligible change across the full sample and update its score',()=>{
    const selected=startingSample(data.rows);
    const pins=selected.slice(0,2);
    const values=r=>platformRow(r,samplingColumns(false),'original',data.checks,false).cells.map(c=>c[0]);
    const {score,swaps}=suggestSwaps(selected,pins,pool,values);
    const first=swaps[0];
    assert.ok(first.improvement>0);
    assert.ok(swaps.every(s=>s.improvement<=first.improvement && !pins.includes(s.previous)));
    const updated=selected.map(r=>r===first.previous?first.row:r);
    assert.equal(suggestSwaps(updated,pins,pool,values).score,score-first.improvement);
});

import {suggestRemovals} from '../demo-app/src/routes/robots/platformBalance.js';

test('removals only recommend real proportional improvements and protect pins',()=>{
    const rows=[[1],[1],[0]];
    const values=r=>r;
    const {swaps}=suggestRemovals(rows,[rows[0]],values);
    assert.deepEqual(swaps.map(s=>s.previous),[rows[1]]);
    assert.equal(suggestRemovals([[1],[1],[1]],[],values).swaps.length,0);
    assert.equal(suggestRemovals([[0]],[],values).swaps.length,0);
    assert.equal(suggestRemovals([[1],[0]],[],values).swaps.length,0);
    assert.deepEqual(replacementTotals([3,4,5],{cells:[[1],[0],[null]]},null),[2,4,5]);
});

import {family,newsOutlet,accessBots,accessValues,accessCost,accessState,accessCsv,repeatableRandom} from '../demo-app/src/routes/robots/access.js';

test('newsroom screening and ownership keep NYT products separate from independent draws',()=>{
    const [nyt,cooking,sports,company]=['The New York Times','Cooking','The Athletic','The New York Times Company'].map(name=>data.rows.find(r=>r.name===name));
    assert.deepEqual([nyt,cooking,sports,company].map(newsOutlet),[true,false,false,false]);
    assert.equal(new Set([nyt,cooking,sports,company].map(family)).size,1);
    const other=data.rows.find(r=>r.name==='CNN');
    assert.deepEqual(balancePlatforms([nyt,sports,cooking,other],[nyt],3,()=>[1],family),[nyt,other]);
    assert.equal(suggestSwaps([nyt,other],[nyt],[sports],r=>[r===sports?0:1],family).swaps.length,0);
});

test('access sample uses named rules for every platform and keeps parent groups distinct',()=>{
    const candidates=data.rows.filter(r=>r.name!=='Associated Press' && newsOutlet(r) && data.checks[r.host]?.rules &&
        accessBots.some(b=>['Blocked','Open'].includes(accessState(data.checks[r.host],b))));
    const values=r=>accessValues(data.checks[r.host],platformRow(r,samplingColumns(true),'current',data.checks,false,accessBots).cells.map(c=>c[0]));
    const sample=balancePlatforms(candidates,[],20,values,family,accessCost,repeatableRandom());
    assert.equal(sample.length,20);
    assert.equal(new Set(sample.map(family)).size,20);
    assert.equal(new Set(sample.map(r=>r.host)).size,20);
    assert.equal(accessState({rules:{'*':'Open'}},'ClaudeBot'),'Unnamed');
    assert.equal(accessState({rules:{ClaudeBot:'Partial'}},'ClaudeBot'),'Partial');
    assert.equal(accessState(null,'ClaudeBot'),'Unknown');
    assert.equal(accessCsv(sample,data.checks).split('\r\n').length,401);
    for(const bot of accessBots) for(const side of ['Blocked','Open']){
        if(candidates.some(r=>accessState(data.checks[r.host],bot)===side))
            assert.ok(sample.some(r=>accessState(data.checks[r.host],bot)===side),bot+' '+side);
    }
});

import {accessPreset} from '../demo-app/src/routes/robots/access.js';
test('open-first preset preserves available rule sides and relationship examples',()=>{
    const eligible=data.rows.filter(r=>r.name!=='Associated Press' && newsOutlet(r) && data.checks[r.host]?.rules &&
        accessBots.some(b=>['Blocked','Open'].includes(accessState(data.checks[r.host],b))));
    const sample=accessPreset(eligible);
    assert.equal(sample.length,20);
    const counts=state=>accessBots.map(bot=>sample.filter(r=>accessState(data.checks[r.host],bot)===state).length);
    const open=counts('Open'), blocked=counts('Blocked');
    assert.ok(open.reduce((a,b)=>a+b)>blocked.reduce((a,b)=>a+b));
    assert.ok(open.filter((n,i)=>n>blocked[i]).length>accessBots.length/2);
    for(const [i,bot] of accessBots.entries()){
        for(const [state,values] of [['Open',open],['Blocked',blocked]])
            if(eligible.some(r=>accessState(data.checks[r.host],bot)===state)) assert.ok(values[i]>0,bot+' '+state);
    }
    for(const [,company] of samplingColumns(true)) for(const kind of ['Deal','Lawsuit']){
        const match=r=>r.companies?.[company]?.[kind];
        if(eligible.some(match)) assert.ok([1,2].includes(sample.filter(match).length),company+' '+kind);
    }
    assert.equal(accessPreset(eligible.filter(r=>r!==sample[0])),null);
});

test('retention preset keeps six originals in place with more opens and representative coverage',()=>{
    const source=startingSample(data.rows);
    const candidates=data.rows.filter(r=>r.name!=='Associated Press' && newsOutlet(r) && data.checks[r.host]?.rules &&
        accessBots.some(b=>['Blocked','Open'].includes(accessState(data.checks[r.host],b))));
    const rows=accessPreset(candidates,true);
    assert.equal(rows.length,20);
    assert.equal(rows.filter(r=>source.includes(r)).length,6);
    assert.equal(rows.filter((r,i)=>source[i]===r).length,6);
    const counts=side=>accessBots.map(bot=>rows.filter(r=>accessState(data.checks[r.host],bot)===side).length);
    const open=counts('Open'),blocked=counts('Blocked');
    assert.ok(open.reduce((a,b)=>a+b)>blocked.reduce((a,b)=>a+b));
    for(const [i,bot] of accessBots.entries()) for(const [side,list] of [['Open',open],['Blocked',blocked]]) {
        if(candidates.some(r=>accessState(data.checks[r.host],bot)===side)) assert.ok(list[i]>0,bot+' '+side);
    }
    for(const [,company] of samplingColumns(true)) for(const kind of ['Deal','Lawsuit']){
        const match=r=>r.companies?.[company]?.[kind];
        if(candidates.some(match)) assert.ok(rows.some(match),company+' '+kind);
    }
});

import {fourReplacements} from '../demo-app/src/routes/robots/access.js';
test('four targeted changes preserve the 16 pinned slots and maximize the open margin',()=>{
    const source=startingSample(data.rows);
    const pool=data.rows.filter(r=>newsOutlet(r) && data.checks[r.host]?.rules &&
        accessBots.some(b=>['Blocked','Open'].includes(accessState(data.checks[r.host],b))));
    const {pins,excluded,selected}=fourReplacements(source,pool,data.checks);
    assert.deepEqual(excluded.map(r=>r.name),['The Seattle Times','Associated Press','CNN','Wisconsin State Journal']);
    assert.equal(pins.length,16);
    assert.equal(selected.length,20);
    assert.equal(new Set(selected.map(family)).size,20);
    assert.ok(pins.every(row=>selected[source.indexOf(row)]===row));
    assert.ok(excluded.every(row=>!selected.includes(row)));
    const margin=r=>accessBots.reduce((s,b)=>s+Number(accessState(data.checks[r.host],b)==='Open')-Number(accessState(data.checks[r.host],b)==='Blocked'),0);
    const best=pool.filter(r=>!source.includes(r)).map(margin).sort((a,b)=>b-a).slice(0,4);
    assert.deepEqual(selected.filter(r=>!pins.includes(r)).map(margin).sort((a,b)=>b-a),best);
});

// Encode a check as +1 and an outline as -1. Unknowns contribute neither.
// Minimize the sum of squared check/outline differences over the whole grid.
// The extra cost of an unknown prevents it winning a tie against a known value.
function vector(row, values) {
    const cells = values(row);
    return {row, signs: cells.map(v => v == null ? 0 : 2*v-1),
        missing: cells.filter(v => v == null).length};
}

function cost(diff,item) {
    let score=item.missing;
    for(let j=0;j<diff.length;j++){
        const v=diff[j]+item.signs[j];
        score+=v*v;
    }
    return score;
}

// Hold every other publication fixed. Their missing-value penalty is constant.
export function rankReplacements(remaining,previous,candidates,values) {
    const old=vector(previous,values);
    const diff=new Int32Array(old.signs.length);
    for(const entry of remaining) {
        const {signs}=vector(entry,values);
        for(let j=0;j<diff.length;j++) diff[j]+=signs[j];
    }
    const baseline=cost(diff,old);
    return candidates.map(entry=>{
        const item=vector(entry,values);
        const improvement=baseline-cost(diff,item);
        const changes=item.signs.filter((v,i)=>v!==old.signs[i]).length;
        return {entry,improvement,changes,missing:item.missing};
    }).sort(compareSwaps);
}

// Normalize by size squared so shrinking the sample alone earns no improvement.
export function suggestRemovals(selected,pins,values) {
    const n=selected.length;
    const items=selected.map(row=>vector(row,values));
    const diff=new Int32Array(items[0]?.signs.length ?? 0);
    for(const item of items) item.signs.forEach((v,j)=>diff[j]+=v);
    const missing=items.reduce((sum,item)=>sum+item.missing,0);
    const score=(diff.reduce((s,x)=>s+x*x,0)+missing)/(n*n || 1);
    const swaps=[];
    if(n>1) for(const item of items) {
        if(pins.includes(item.row)) continue;
        const next=diff.reduce((s,x,j)=>s+(x-item.signs[j])**2,missing-item.missing);
        const improvement=score-next/((n-1)**2);
        if(improvement>1e-12) swaps.push({previous:item.row,improvement});
    }
    return {score,swaps:swaps.sort((a,b)=>b.improvement-a.improvement)};
}

// One best improving swap per unpinned slot. Reuse candidate vectors across slots.
export function suggestSwaps(selected,pins,pool,values) {
    const current=selected.map(row=>vector(row,values));
    const locked=new Set(pins);
    const used=new Set(selected.map(row=>row.host));
    const members=new Set(selected);
    const candidates=pool.filter(r=>r.host && !members.has(r)).map(row=>vector(row,values));
    const diff=new Int32Array(current[0]?.signs.length ?? 0);
    for(const item of current) item.signs.forEach((v,j)=>diff[j]+=v);
    const score=diff.reduce((s,x)=>s+x*x,0)+current.reduce((s,x)=>s+x.missing,0);
    const swaps=[];
    for(const old of current) {
        if(locked.has(old.row)) continue;
        const rest=diff.map((v,j)=>v-old.signs[j]);
        const baseline=cost(rest,old);
        let best;
        for(const item of candidates) {
            if(used.has(item.row.host) && item.row.host!==old.row.host) continue;
            const improvement=baseline-cost(rest,item);
            if(improvement<=0 || (best && improvement<best.improvement)) continue;
            const changes=item.signs.filter((v,j)=>v!==old.signs[j]).length;
            const option={previous:old.row,row:item.row,improvement,changes,missing:item.missing};
            if(!best || compareSwaps(option,best)<0) best=option;
        }
        if(best) swaps.push(best);
    }
    return {score,swaps:swaps.sort(compareSwaps)};
}

function compareSwaps(a,b) {
    return b.improvement-a.improvement || a.missing-b.missing || a.changes-b.changes;
}

function shuffled(items) {
    const copy = items.slice();
    for (let i=copy.length-1;i>0;i--) {
        const j = Math.floor(Math.random()*(i+1));
        [copy[i],copy[j]] = [copy[j],copy[i]];
    }
    return copy;
}

export function balancePlatforms(pool,pins,target,values) {
    if (!Number.isInteger(target) || target < pins.length || target < 1) {
        throw new RangeError('The target must be positive and include every pin.');
    }
    const fixed = new Set(pins.map(r=>r.host));
    const candidates = pool.filter(r=>r.host && !fixed.has(r.host)).map(r=>vector(r,values));
    if (target===pins.length || !candidates.length) return [...pins];
    const locked = pins.map(r=>vector(r,values));
    const dimensions = candidates[0].signs.length;
    const count = Math.min(target-pins.length,new Set(candidates.map(c=>c.row.host)).size);
    let bestScore = Infinity;
    let best = [];
    // Multiple randomized starts for small samples. Bound the work for large draws.
    const runs = Math.min(12,Math.max(1,Math.floor(360/count)));
    for (let run=0;run<runs;run++) {
        const order=shuffled(candidates);
        const used=new Set();
        const chosen=[];
        const diff=new Int32Array(dimensions);
        function add(item,sign) {
            for(let j=0;j<dimensions;j++) diff[j]+=sign*item.signs[j];
        }
        function cheapest(current) {
            let choice=current;
            let score=current ? cost(diff,current) : Infinity;
            for(const item of order) {
                if(used.has(item.row.host)) continue;
                const next=cost(diff,item);
                if(next<score) {choice=item;score=next;}
            }
            return choice;
        }
        for(const item of locked) add(item,1);
        for(let i=0;i<count;i++) {
            const item=cheapest(null);
            add(item,1);
            used.add(item.row.host);
            chosen.push(item);
        }
        // Reconsider one unpinned slot at a time, accepting strict improvements.
        for(let pass=0;pass<6;pass++){
            let changed=false;
            for(const i of shuffled(chosen.map((_,index)=>index))){
                const old=chosen[i];
                used.delete(old.row.host);
                add(old,-1);
                const next=cheapest(old);
                if(old!==next) changed=true;
                chosen[i]=next;
                used.add(next.row.host);
                add(next,1);
            }
            if(!changed) break;
        }
        const score=diff.reduce((s,x)=>s+x*x,0)+chosen.reduce((s,x)=>s+x.missing,0);
        if(score<bestScore) {
            bestScore=score;
            best=chosen.map(c=>c.row);
        }
        if(!score) break;
    }
    return [...pins,...best];
}

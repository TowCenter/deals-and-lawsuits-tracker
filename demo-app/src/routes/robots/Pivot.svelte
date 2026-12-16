<script>
    import {parent,accessValues,accessCost} from './access.js';
    import {tick} from 'svelte';
    import {rankReplacements,suggestSwaps,suggestRemovals} from './platformBalance.js';
    import {samplingColumns,measures,platformRow,pivotPlatforms,combinedCsv,differences,replacementTotals} from './pivot.js';
    import {publicationName} from './balance.js';
    let {access,key,blockedReason,rows,exclude,remove,choose,searchPlatform,selected,checks,direct,exportText,pins,pin,swap,pool,source=$bindable(),chosen=$bindable(),extended=$bindable(),showSupply}=$props();
    export function exportGrid() {
        exportText(combinedCsv(entries,columns),'platform-comparison');
    }
    let adding=$state(false);
    let excludePrevious=$state(false);
    let searchField=$state();
    let tip=$state(null);
    function showTip(event,text) {
        const rect=event.currentTarget.getBoundingClientRect();
        const width=Math.min(300,window.innerWidth-24);
        tip={text,width,x:Math.max(12,Math.min(rect.left+rect.width/2-width/2,window.innerWidth-width-12)),
            y:rect.top>160?rect.top-6:rect.bottom+6,above:rect.top>160};
    }
    let search=$state('');
    let target=$state.raw(null);
    let hovered=$state.raw(null);
    let focused=$state.raw(null);
    let overall=$state(false);
    let history=$state.raw([]);
    let picked=$state.raw(null);
    const indices=$derived(samplingColumns(extended).flatMap(column=>
        measures.map((_,j)=>columns.indexOf(column)*measures.length+j)));
    const metric=$derived(access?accessCost:null);
    const values=entry=>{
        const cells=indices.map(i=>entry.cells[i][0]);
        return access?accessValues(checks[entry.row.host],cells):cells;
    };
    let removing=$state(false);
    const suggestionTitle=$derived(removing?'Suggested removals':'Suggested swaps');
    const sampleValues=row=>values(valuesFor(row));
    const suggestions=$derived(!overall ? null : removing ? suggestRemovals(selected,pins,sampleValues,metric) : suggestSwaps(selected,pins,pool,sampleValues,key,metric));
    const active=$derived(overall ? picked ?? suggestions.swaps[0] : null);
    const position=$derived(active ? suggestions.swaps.indexOf(active) : -1);
    let swapList=$state();
    let gesture=null;
    function browse(step) {
        if(!active || suggestions.swaps.length<2) return;
        const count=suggestions.swaps.length;
        const index=(position+step+count)%count;
        picked=suggestions.swaps[index];
        const button=swapList.children[index];
        const item=button.getBoundingClientRect();
        const list=swapList.getBoundingClientRect();
        if(item.top<list.top) swapList.scrollTop+=item.top-list.top;
        else if(item.bottom>list.bottom) swapList.scrollTop+=item.bottom-list.bottom;
    }
    function navigate(event) {
        if(!active || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
        if(event.key!=='ArrowLeft' && event.key!=='ArrowRight') return;
        event.preventDefault();
        browse(event.key==='ArrowLeft'?-1:1);
    }
    // Trackpads emit a stream of wheel events including momentum after release.
    function trackpad(node) {
        let last=-Infinity, distance=0, moved=false;
        function wheel(event) {
            if(!active || suggestions.swaps.length<2 || event.ctrlKey ||
                Math.abs(event.deltaX)<=Math.abs(event.deltaY)*1.5) return;
            if(event.cancelable) event.preventDefault();
            if(event.timeStamp-last>180) {
                distance=0;
                moved=false;
            }
            last=event.timeStamp;
            distance+=event.deltaX*(event.deltaMode===1?16:event.deltaMode===2?node.clientWidth:1);
            if(!moved && Math.abs(distance)>=42) {
                browse(distance>0?1:-1);
                moved=true;
            }
        }
        node.addEventListener('wheel',wheel,{passive:false});
        return {destroy:()=>node.removeEventListener('wheel',wheel)};
    }
    function startSwipe(event) {
        gesture=null;
        if(!active || suggestions.swaps.length<2 || !event.isPrimary || event.button!==0 || event.target.closest('button')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        gesture={id:event.pointerId,x:event.clientX,y:event.clientY};
    }
    function finishSwipe(event) {
        if(gesture?.id!==event.pointerId) return;
        const dx=event.clientX-gesture.x;
        const dy=event.clientY-gesture.y;
        gesture=null;
        if(Math.abs(dx)>=42 && Math.abs(dx)>Math.abs(dy)*1.5) browse(dx<0?1:-1);
    }
    const preview=$derived(overall ? active?.row : hovered ?? focused);
    const outgoing=$derived(overall ? active?.previous : target);
    const proposed=$derived(preview || active ? replacementTotals(totals,outgoing?valuesFor(outgoing):null,preview?valuesFor(preview):null) : totals);
    function clearPreview() {
        hovered=null;
        focused=null;
    }
    let dialog;
    const columns=$derived(pivotPlatforms.slice(0,extended?10:6));
    const valuesFor=row=>platformRow(row,columns,source,checks,direct,chosen);
    const entries=$derived(selected.map(valuesFor));
    const totals=$derived(entries[0]?.cells.map((_,i)=>entries.filter(e=>e.cells[i][0]===1).length) || Array(columns.length*3).fill(0));
    const mixed=$derived(source==='original' && entries.some(e=>e.origin==='current'));
    const noMatches=$derived(totals.map((_,i)=>entries.filter(e=>e.cells[i][0]===0).length));
    const unavailable=$derived(totals.map((n,i)=>entries.length-n-noMatches[i]));
    const balancedCount=$derived(totals.filter((n,i)=>n+noMatches[i]>0 && Math.abs(n-noMatches[i])<=1).length);
    // The availability ceiling for a column counts each free host once and
    // excludes other publications on a host already committed by a pin.
    const supply=$derived.by(()=>{
        if(!showSupply) return [];
        const locked=new Set(pins.map(key));
        const buckets=totals.map(()=>[new Set(),new Set()]);
        for(const r of [...pins,...pool.filter(r=>!locked.has(key(r)))]) {
            valuesFor(r).cells.forEach(([v],i)=>{
                if(v!==null) buckets[i][v].add(key(r));
            });
        }
        return buckets.map(([no,yes])=>[no.size,yes.size]);
    });

    const ranked=$derived.by(()=>{
        if (!target) return [];
        const before=entries.find(e=>e.row===target);
        if(!before) return [];
        const remaining=entries.filter(e=>e!==before);
        const others=remaining.map(e=>e.row);
        const candidates=pool.filter(r=>r!==target && !blockedReason(r,others)).map(valuesFor);
        return rankReplacements(remaining,before,candidates,values,metric).map(({entry,improvement})=>({
            row:entry.row,improvement,changes:differences(before,entry,columns)
        }));
    });
    const options=$derived.by(()=>{
        const term=search.trim().toLowerCase();
        const found=row=>[publicationName(row),row.name,row.host,row.site?.name,...row.names].join(' ').toLowerCase().includes(term);
        if(!adding) return ranked.filter(({row})=>found(row));
        return rows.filter(found).map(row=>({row,blocked:selected.includes(row) ? 'Already selected' :
            blockedReason(row,selected)}));
    });
    export async function suggest() {
        clearPreview();
        overall=true;
        await tick();
        dialog.showModal();
    }
    function applySuggestion(option,undo=false) {
        clearPreview();
        picked=null;
        if(undo) {
            if(option.restore) option.restore();
            else swap(option.row,option.previous,false);
            history=history.slice(0,-1);
        } else {
            if(option.row) swap(option.previous,option.row,false);
            else option={...option,restore:remove(option.previous,true)};
            history=[...history,option];
        }
    }
    function closePicker() {
        target=null;
        gesture=null;
        adding=overall=removing=excludePrevious=false;
        history=[];
        picked=null;
        clearPreview();
    }
    export async function addPublication(row) {
        clearPreview();
        target=null;
        adding=true;
        search=row?.host || row?.name || '';
        await tick();
        dialog.showModal();
        searchField.focus();
        searchField.select();
    }
    export async function replace(row,avoid=false) {
        excludePrevious=avoid && !pins.includes(row);
        adding=false;
        clearPreview();
        target=row;
        search='';
        await tick();
        dialog.showModal();
        searchField.focus();
    }
    function confirmSwap(row) {
        const previous=target;
        dialog.close();
        if(previous) {
            if(excludePrevious) exclude(previous);
            swap(previous,row);
        }
        else choose(row);
    }
    const stateName = v=> v===null?'Unknown':v?'Yes':'No';
</script>

{#if selected.length}
<div class="pivot">
    <div class="legend">
        {#each measures as [name],i}
            <span><i data-kind={i} class="yes">✓</i> {i===0?'Crawler blocked':name} · <b>{totals.reduce((sum,v,j)=>j%3===i?sum+v:sum,0)}</b></span>
        {/each}
        <span><i></i> No match</span><span>— Unknown</span>
        <small class="origin">{source==='current'?'Current snapshot':mixed?'Original sample + current additions':'Original sample'}</small>
    </div>
    {#if tip}
        <div class="tooltip" role="tooltip" style:left={tip.x+'px'} style:top={tip.y+'px'} style:width={tip.width+'px'} class:above={tip.above}>{tip.text}</div>
    {/if}
    {#if showSupply}<p>Available counts include pins and eligible hosts. Each column is counted separately. Publications can overlap across columns.</p>{/if}
    {#if access}<p>In the platform summary, a robots check means at least one crawler is blocked, including by a general rule. An outline does not establish open access.</p>{/if}
    {#if extended}<p>Product variants share a company. Balancing uses Perplexity Pro and Grok3 once each to avoid double weighting.</p>{/if}
    <div class="sheet" onscroll={()=>tip=null}>
        <table aria-label="Robots, deals and lawsuits by platform">
            <thead>
                <tr><th rowspan="2" class="name">Publication</th>
                    {#each columns as c}<th scope="colgroup" colspan="3" class="end">{c[0]}</th>{/each}
                </tr>
                <tr>{#each columns as c}
                    {#each measures as [name],j}
                        <th scope="col" class:end={j===2}>
                            {#if j===0}{name}
                            {:else}
                                <button class="lookup" title={'Search current tracker for '+c[1]+' '+name.toLowerCase()+'s'}
                                    aria-label={'Find '+c[0]+' '+name.toLowerCase()+'s'}
                                    onclick={()=>searchPlatform(name,c[1])}>{name}</button>
                            {/if}
                        </th>
                    {/each}
                {/each}</tr>
            </thead>
            <tbody>
                {#each entries as e (e.row)}
                    {@const name=publicationName(e.row)}
                    {@const pinned=pins.includes(e.row)}
                    <tr>
                        <th class="name" scope="row">
                            <div class="publication">
                                <span class="title" title={name+' · '+(parent(e.row)||'Parent unrecorded')}>{name}</span>
                                {#if mixed && e.origin==='current'}<small>Current</small>{/if}
                                <button class="action" aria-label={(pinned?'Unpin ':'Pin ')+name} title={pinned?'Unpin':'Pin'} aria-pressed={pinned} onclick={()=>pin(e.row)}>
                                    <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path d="M14 3l7 7-3 1-4 5v4L4 10h4l5-4z" fill={pinned?'currentColor':'none'}/>
                                        <path d="M9 15l-6 6"/>
                                    </svg>
                                </button>
                                <button class="action" title="Replace" aria-label={'Replace '+name} onclick={()=>replace(e.row)}>
                                    <svg viewBox="0 0 24 24" aria-hidden="true">
                                        <path d="M3 7h17l-4-4m4 4-4 4M21 17H4l4 4m-4-4 4-4"/>
                                    </svg>
                                </button>
                                <button class="action remove" disabled={pinned} title={pinned?'Unpin to remove':'Remove from sample'} aria-label={'Remove '+name+' from sample'} onclick={()=>remove(e.row)}>
                                    <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 6l12 12M18 6L6 18"/></svg>
                                </button>
                            </div>
                        </th>
                        {#each e.cells as [value,info],i}
                            {@const caption=[publicationName(e.row),columns[Math.floor(i/3)][0],measures[i%3][0],stateName(value)].join(' · ')}
                            {@const description=caption+' · '+info}
                            <td class:end={i%3===2}>
                                <button class="cell" aria-label={description}
                                    onpointerenter={event=>showTip(event,description)} onpointerleave={()=>tip=null}
                                    onfocus={event=>showTip(event,description)} onblur={()=>tip=null}
                                    onclick={event=>showTip(event,description)} onkeydown={event=>{if(event.key==='Escape') tip=null}}>
                                    {#if value===null}—{:else if value===1}<i data-kind={i%3} class="yes">✓</i>{:else}<i></i>{/if}
                                </button>
                            </td>
                        {/each}
                    </tr>
                {/each}
            </tbody>
            <tfoot>
                <tr><th class="name">Total</th>
                    {#each totals as n,i}<td class:end={i%3===2} class:even={n+noMatches[i]>0 && Math.abs(n-noMatches[i])<=1}>{n}</td>{/each}
                </tr>
                {#if unavailable.some(Boolean)}
                    <tr><th class="name">Unknown</th>{#each unavailable as n,i}<td class:end={i%3===2}>{n}</td>{/each}</tr>
                {/if}
                {#if showSupply}
                    {#each ['Available · Yes','Available · No match'] as title,k}
                        <tr><th class="name">{title}</th>
                            {#each supply as pair,i}<td class:end={i%3===2}>{pair[1-k]}</td>{/each}
                        </tr>
                    {/each}
                {/if}
            </tfoot>
        </table>
    </div>
    <div class="foot">
        {#if access}<span>See Crawler access for named open and blocked totals.</span>
        {:else}<span>{balancedCount} of {totals.length} columns within one of an even split</span>{/if}
        <span>Select a Deal or Lawsuit heading to search all publications.</span>
    </div>

</div>

{/if}
<svelte:window onkeydown={navigate} onscroll={()=>tip=null} onresize={()=>tip=null}/>
<dialog bind:this={dialog} onclose={closePicker} aria-label={overall?suggestionTitle:adding?'Add publication':'Replace publication'}>
    {#if target || adding || overall}
        <div class="top"><h3>{overall?suggestionTitle:adding?'Add publication':'Replace '+publicationName(target)}</h3>
            {#if overall}
                <button onclick={()=>{picked=null;removing=!removing}}>{removing?'Suggest swaps':'Suggest removals'}</button>
            {/if}
            <button onclick={()=>dialog.close()}>{overall?'Done':'Cancel'}</button></div>
        {#if overall}
            {#if removing}
                <p>These removals improve the active score after adjusting for sample size. Pinned publications stay in place.</p>
            {:else}
            <p>Best swap for each unpinned publication, ranked by improvement in the active balance score. Each swap keeps the other rows in place and leaves the new publication unpinned.</p>
            {/if}
            <div class="top" aria-live="polite">
                {#if history.length}
                    {@const last=history.at(-1)}
                    <span>Applied {history.length} · {last.row?publicationName(last.previous)+' → '+publicationName(last.row):'Removed '+publicationName(last.previous)}</span>
                    <button onclick={()=>applySuggestion(last,true)}>{last.row?'Undo swap':'Undo removal'}</button>
                {/if}
            </div>
        {:else}
        <p>{adding?'Click to add and pin a publication without replacing any existing rows.':'Best balance first using your sample settings. Click to replace and pin.'} Hover or focus to preview totals.</p>
        {/if}
        {#if target && !pins.includes(target)}
            <label class="avoid"><input type="checkbox" bind:checked={excludePrevious}/> Exclude {publicationName(target)} from future draws and suggestions this session</label>
        {/if}
        <div class="picker">
            <div class="choices">
                {#if overall}
                    {#key history.length+':'+removing}
                    <div class="options" bind:this={swapList}>
                        {#each suggestions.swaps as option (option.previous)}
                            <button class:previewing={active===option}
                                aria-pressed={active===option}
                                onpointermove={event=>{if(event.pointerType==='mouse' && (event.movementX || event.movementY)) picked=option}}
                                onfocus={()=>picked=option}
                                onclick={()=>picked=option}>
                                {publicationName(option.previous)}{#if option.row} → <b>{publicationName(option.row)}</b>{/if}
                                <span>{Number((100*option.improvement/suggestions.score).toPrecision(2))}% less imbalance</span>
                            </button>
                        {:else}
                            <p>{pins.length===selected.length?'All publications are pinned. Unpin one to see suggestions.':removing?'No single removal improves balance. You can still remove a publication using × in the table.':'No single swap improves balance with the current pins and filters.'}</p>
                        {/each}
                    </div>
                    {/key}
                {:else}
                <input bind:this={searchField} class="search" type="search" aria-label={adding?'Search publications':'Search replacements'} placeholder="Search publications or hosts" bind:value={search} oninput={clearPreview}/>
                <div class="options">
                    {#each options.slice(0,40) as option (option.row)}
                        <button disabled={!!option.blocked} class:previewing={preview===option.row && !option.blocked}
                            onpointerenter={()=>hovered=option.blocked?null:option.row} onpointerleave={()=>hovered=null}
                            onfocus={()=>focused=option.row} onblur={()=>focused=null}
                            onclick={()=>confirmSwap(option.row)}>
                            <b>{publicationName(option.row)}</b> · {option.row.host || 'No mapped domain'}
                            {#if adding}
                                <span>{option.blocked || (valuesFor(option.row).origin==='original'?'Original sample':checks[option.row.host]?.rules?'Current snapshot':'Current tracker · robots unknown')}</span>
                            {:else}
                                <span><strong>{option.improvement>0?'Improves balance':option.improvement<0?'Less balanced':'Same balance'}</strong> · {option.changes.length ? option.changes.join(' · ') : 'Exact match across all visible columns'}</span>
                            {/if}
                        </button>
                    {:else}
                        <p>No matches. Try another name or broaden the publication pool and company conditions.</p>
                        {#if excludePrevious && !ranked.length}
                            <button onclick={()=>{exclude(target);remove(target);dialog.close()}}>Exclude without replacement</button>
                        {/if}
                    {/each}
                </div>
                {#if options.length>40}<p>Showing 40 of {options.length} matches. Search to narrow the list.</p>{/if}
                {/if}
            </div>
            <div class="preview" use:trackpad role="group" aria-label="Totals preview" class:swipeable={overall && suggestions.swaps.length>1}
                onpointerdown={startSwipe} onpointerup={finishSwipe} onpointercancel={()=>gesture=null}>
                {#if overall && suggestions.swaps.length>1}
                    <div class="browse">
                        <button aria-label={removing?'Previous removal':'Previous swap'} title="Previous (←)" onclick={()=>browse(-1)}>←</button>
                        <span aria-live="polite">{removing?'Removal':'Swap'} {position+1} of {suggestions.swaps.length}</span>
                        <button aria-label={removing?'Next removal':'Next swap'} title="Next (→)" onclick={()=>browse(1)}>→</button>
                    </div>
                {/if}
                <div aria-live="polite" class="preview-title" class:swapTitle={overall} title={preview?publicationName(preview):''}>
                    {active && removing ? 'Without '+publicationName(active.previous) : active ? publicationName(active.previous)+' → '+publicationName(active.row) : preview ? 'With '+publicationName(preview) : 'Current totals'}
                </div>
                <table aria-label={removing?'Removal totals by platform':adding?'Addition totals by platform':'Replacement totals by platform'}>
                    <thead><tr><th>Platform</th><th>Robots</th><th>Deals</th><th>Lawsuits</th></tr></thead>
                    <tbody>
                        {#each columns as column,i}
                            <tr>
                                <th scope="row">{column[0]}</th>
                                {#each measures as measure,j}
                                    {@const k=i*measures.length+j}
                                    {@const delta=proposed[k]-totals[k]}
                                    <td class:gain={delta>0} class:loss={delta<0}>
                                        {totals[k]}{#if delta} → {proposed[k]}{/if}
                                    </td>
                                {/each}
                            </tr>
                        {/each}
                    </tbody>
                </table>
                {#if active}
                    <div class="top">
                        {#if removing}
                            <span>{selected.length} → {selected.length-1} publications · {Number((100*active.improvement/suggestions.score).toPrecision(2))}% less imbalance</span>
                        {:else}
                            <span>Imbalance {Number(suggestions.score.toFixed(2))} → {Number((suggestions.score-active.improvement).toFixed(2))}</span>
                        {/if}
                        <button class="apply" onclick={()=>applySuggestion(active)}>{removing?'Remove from sample':'Apply swap'}</button>
                    </div>
                    {#if removing}<p>This publication stays eligible for future draws. Undo is available until you close this dialog.</p>
                    {:else if access}<p>Lower is better. The score favors more named opens than blocks, examples of both where possible and one or two deals and lawsuits per company.</p>
                    {:else}<p>Lower is better. The score adds up squared gaps between checks and outlines for each company and measure, plus one per unknown.</p>{/if}
                {:else if overall && !removing}
                    <p>Current imbalance {Number(suggestions.score.toFixed(2))}</p>
                {:else}
                <p>{!preview ? 'Totals count check marks across the sample.' : proposed.every((n,i)=>n===totals[i]) ? 'All totals stay the same.' : 'Changed cells show current → proposed totals.'}</p>
                {/if}
            </div>
        </div>
    {/if}
</dialog>
<style>
    .tooltip{position:fixed;z-index:20;box-sizing:border-box;padding:9px 12px;color:white;background:#19354d;border-radius:4px;font:13px/1.45 "Graphik Web",Helvetica,sans-serif;pointer-events:none;overflow-wrap:anywhere;box-shadow:0 3px 10px #102d451f}
    .tooltip.above{transform:translateY(-100%)}
    .options button:disabled{opacity:.6;cursor:default}
    .pivot{background:white;margin:0}
    .foot{display:flex;gap:12px;justify-content:space-between;color:#666;font-size:12px;margin:10px 0 16px}
    .origin{margin-left:auto;font-size:12px;color:#666}
    .top{font-size:13px}
    .top,.legend,.legend span{display:flex;align-items:center;flex-wrap:wrap;gap:8px}
    .top{margin:15px 0;column-gap:20px}
    .legend{gap:16px;margin:10px 0;font-size:13px}
    h3{font:bold 22px Georgia,serif;margin:0 auto 0 0;color:#173651}
    p{font-size:13px;color:#435b71;margin:10px 0;overflow-wrap:anywhere}
    button,.search{background:white;color:#204766;border:1px solid #bbb;padding:7px 10px;border-radius:2px;font:500 13px "Graphik Web",Helvetica,sans-serif;max-width:100%;box-sizing:border-box}
    button{cursor:pointer}
    .sheet{overflow:auto;max-height:calc(100dvh - 150px);--row:clamp(21px,calc((100dvh - 304px)/20),31px);border-block:1px solid #bbb}
    table{width:100%;font:13px/1.25 "Graphik Web",Helvetica,sans-serif;color:#162738;border-spacing:0;white-space:nowrap}
    th,td{padding:0;border-bottom:1px solid #e6e6e6;text-align:center}
    .name{position:sticky;left:0;z-index:1;text-align:left;padding:0 6px;background:#fff;width:236px;min-width:224px;max-width:250px}
    thead,tfoot{position:sticky;z-index:2}
    thead{top:0;background:white;color:#254c6f}
    thead th{padding:5px 4px;font:600 16px "Lyon Text Web",Georgia,serif}
    thead .name{background:#fff}
    thead tr+tr th{background:#f7f7f7;color:#444;font:500 11px "Graphik Web",Helvetica,sans-serif;padding:4px 3px}
    button.lookup{font:inherit;padding:0;border:0;color:#254c6f;text-decoration:underline;text-underline-offset:2px;background:none}
    button.lookup:hover{color:#111}
    .end{border-right:1px solid #ddd}
    .publication{display:flex;align-items:center;gap:2px;height:var(--row)}
    .title{font-size:13px;font-weight:500;color:#222;margin-right:auto;overflow:hidden;text-overflow:ellipsis}
    .action svg{width:15px;height:15px;stroke:currentColor;fill:none;stroke-width:1.8;stroke-linecap:round;stroke-linejoin:round}
    small{margin-left:6px;color:#186259}
    .cell,.action{border:none;border-radius:0;background:transparent}
    .action{color:#53697b;display:grid;place-items:center;flex:0 0 24px;height:min(var(--row),24px);padding:0;border-radius:3px}
    .action.remove:hover:enabled{background:#f4d4d4;color:#872b2b}
    .action.remove:disabled{opacity:.35;cursor:default}
    .action:focus-visible,.cell:focus-visible{outline:2px solid #254c6f;outline-offset:-2px}
    .cell{display:grid;place-items:center;height:var(--row);width:100%;padding:0 3px;min-width:33px}
    i{box-sizing:border-box;display:inline-grid;place-items:center;vertical-align:middle;width:16px;height:16px;border:1px solid #aab8c2;border-radius:3px;color:white;font:700 14px/1 Arial,sans-serif}
    .yes{border-color:transparent;background:#d9eafa;color:#254c6f;border-color:transparent}
    .yes[data-kind="1"]{background:#d6ecd6;color:#285b31}
    .yes[data-kind="2"]{background:#f4d4d4;color:#872b2b}
    tbody tr:hover,.cell:hover,.action:hover,.options button:hover{background:#e6f2fa}
    tfoot{bottom:0;background:#f7f7f7;font-weight:bold}
    tfoot td,tfoot th{padding:5px 0}
    tfoot tr:first-child>*{border-top:2px solid #294661}
    .even{color:#14663a;background:#e4f3e5}
    .action[aria-pressed=true]{background:#d6ecd6;color:#096046}
    dialog{width:min(980px,96vw);box-sizing:border-box;border:0;border-radius:7px;padding:20px;color:#182d40}
    dialog::backdrop{background:#0b233966}
    .avoid{display:flex;align-items:center;gap:6px;font-size:13px;margin-bottom:12px}
    .picker{display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,1fr);gap:22px}
    button.apply{background:#254c6f;color:white}
    .swipeable{touch-action:pan-y pinch-zoom;user-select:none;overscroll-behavior-x:contain}
    .browse{display:flex;align-items:center;justify-content:space-between;gap:8px;margin-bottom:8px;font-size:13px;color:#254c6f}
    .browse button{font-size:20px;line-height:1;min-width:44px;min-height:40px}
    .browse button:hover{background:#edf5fa}
    .preview{min-width:0;font-variant-numeric:tabular-nums}
    .preview-title{font:600 17px/34px "Lyon Text Web",Georgia,serif;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:#254c6f}
    .preview-title.swapTitle{white-space:normal;line-height:1.3}
    .preview table{table-layout:fixed;margin-top:10px}
    .preview th:first-child{width:31%;text-align:left}
    .preview th,.preview td{font:500 13px/1.3 "Graphik Web",Helvetica,sans-serif;padding:10px 3px}
    .preview thead th{font-weight:600;background:#f3f5f7}
    .preview .gain{color:#175838;background:#def2e5;font-weight:600}
    .preview .loss{color:#8c302d;background:#f9e6e4;font-weight:600}
    .options .previewing{background:#edf5fa;border-color:#254c6f}
    @media(max-width:800px){
        .picker{grid-template-columns:minmax(0,1fr);gap:5px}
        .preview{grid-row:1}
        .preview th,.preview td{font-size:12px;padding:4px 0}
        .picker .options{max-height:29vh}
    }
    .search,.options button{width:100%;text-align:left}
    .options{max-height:48vh;overflow:auto;margin-top:10px}
    .options button{padding:12px;margin:3px 0;font-weight:400}
    .options span{display:block;color:#435b71;font-size:12px;margin-top:5px}
    @media(max-width:650px){.name{min-width:155px;max-width:155px}.pivot{padding:7px}}
</style>

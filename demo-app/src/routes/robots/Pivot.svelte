<script>
    import {measures,platformRow,pivotPlatforms,combinedCsv,differences,replacementTotals} from './pivot.js';
    import {publicationName} from './balance.js';
    let {searchPlatform,selected,checks,direct,exportText,pins,pin,swap,pool,source=$bindable(),chosen=$bindable(),extended=$bindable(),showSupply}=$props();
    export function exportGrid() {
        exportText(combinedCsv(entries,columns),'platform-comparison');
    }
    let detail=$state('');
    let search=$state('');
    let target=$state.raw(null);
    let hovered=$state.raw(null);
    let focused=$state.raw(null);
    const preview=$derived(hovered ?? focused);
    const proposed=$derived(target && preview ? replacementTotals(totals,valuesFor(target),valuesFor(preview)) : totals);
    function clearPreview() {
        hovered=null;
        focused=null;
    }
    let dialog;
    const columns=$derived(pivotPlatforms.slice(0,extended?10:6));
    const valuesFor=row=>platformRow(row,columns,source,checks,direct,chosen);
    const entries=$derived(selected.map(valuesFor));
    const totals=$derived(entries[0]?.cells.map((_,i)=>entries.filter(e=>e.cells[i][0]===1).length) || []);
    const mixed=$derived(source==='original' && entries.some(e=>e.origin==='current'));
    const noMatches=$derived(totals.map((_,i)=>entries.filter(e=>e.cells[i][0]===0).length));
    const unavailable=$derived(totals.map((n,i)=>entries.length-n-noMatches[i]));
    const balancedCount=$derived(totals.filter((n,i)=>n+noMatches[i]>0 && Math.abs(n-noMatches[i])<=1).length);
    // The availability ceiling for a column counts each free host once and
    // excludes other publications on a host already committed by a pin.
    const supply=$derived.by(()=>{
        if(!showSupply) return [];
        const locked=new Set(pins.map(r=>r.host));
        const buckets=totals.map(()=>[new Set(),new Set()]);
        for(const r of [...pins,...pool.filter(r=>!locked.has(r.host))]) {
            valuesFor(r).cells.forEach(([v],i)=>{
                if(v!==null) buckets[i][v].add(r.host);
            });
        }
        return buckets.map(([no,yes])=>[no.size,yes.size]);
    });
    const used=$derived(new Set(selected.map(r=>r.host)));
    const ranked=$derived.by(()=>{
        if (!target) return [];
        const before=valuesFor(target);
        return pool.filter(r=>!used.has(r.host)).map(row=>{
            const next=valuesFor(row);
            return {row,origin:next.origin,changes:differences(before,next,columns)};
        }).sort((a,b)=>a.changes.length-b.changes.length);
    });
    const options=$derived(ranked.filter(({row})=>[publicationName(row),row.host,row.site?.name]
        .join(' ').toLowerCase().includes(search.trim().toLowerCase())));
    export function replace(row) {
        clearPreview();
        target=row;
        search='';
        dialog.showModal();
    }
    function confirmSwap(row) {
        const previous=target;
        dialog.close();
        swap(previous,row);
        detail=publicationName(row)+' replaced '+publicationName(previous)+' and is pinned.';
    }
    const stateName = v=> v===null?'Unknown':v?'Yes':'No';
</script>

<div class="pivot">
    <div class="legend">
        {#each measures as [name],i}
            <span><i data-kind={i} class="yes">✓</i> {i===0?'Crawler blocked':name} · <b>{totals.reduce((sum,v,j)=>j%3===i?sum+v:sum,0)}</b></span>
        {/each}
        <span><i></i> No match</span><span>— Unknown</span>
        <small class="origin">{source==='current'?'Current snapshot':mixed?'Original sample + current additions':'Original sample'}</small>
    </div>
    {#if detail}<p aria-live="polite">{detail}</p>{/if}
    {#if showSupply}<p>Available counts include pins and eligible hosts. Each column is counted separately. Publications can overlap across columns.</p>{/if}
    {#if extended}<p>Product variants share a company. Balancing uses Perplexity Pro and Grok3 once each to avoid double weighting.</p>{/if}
    <div class="sheet">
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
                                <span class="title" title={name}>{name}</span>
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
                            </div>
                        </th>
                        {#each e.cells as [value,info],i}
                            {@const caption=[publicationName(e.row),columns[Math.floor(i/3)][0],measures[i%3][0],stateName(value)].join(' · ')}
                            <td class:end={i%3===2}>
                                <button class="cell" aria-label={caption} title={info} onclick={()=>detail=caption+' · '+info}>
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
        <span>{balancedCount} of {totals.length} columns within one of an even split</span>
        <span>Select a Deal or Lawsuit heading to search all publications.</span>
    </div>

</div>

<dialog bind:this={dialog} onclose={()=>{target=null;clearPreview()}} aria-label="Replace publication">
    {#if target}
        <div class="top"><h3>Replace {publicationName(target)}</h3><button onclick={()=>dialog.close()}>Cancel</button></div>
        <p>Hover or focus a publication to preview totals. Click to replace and pin it.</p>
        <div class="picker">
            <div class="choices">
                <input class="search" type="search" aria-label="Search replacements" placeholder="Search publications or hosts" bind:value={search} oninput={clearPreview}/>
                <div class="options">
                    {#each options.slice(0,40) as option (option.row)}
                        <button class:previewing={preview===option.row}
                            onpointerenter={()=>hovered=option.row} onpointerleave={()=>hovered=null}
                            onfocus={()=>focused=option.row} onblur={()=>focused=null}
                            onclick={()=>confirmSwap(option.row)}>
                            <b>{publicationName(option.row)}</b> · {option.row.host} · {option.origin}
                            <span>{option.changes.length ? option.changes.join(' · ') : 'Exact match across all visible columns'}</span>
                        </button>
                    {:else}
                        <p>No matches. Try another name or broaden the publication pool and company conditions.</p>
                    {/each}
                </div>
                {#if options.length>40}<p>Closest 40 of {options.length} matches. Search to narrow the list.</p>{/if}
            </div>
            <div class="preview">
                <div aria-live="polite" class="preview-title" title={preview?publicationName(preview):''}>
                    {preview ? 'With '+publicationName(preview) : 'Current totals'}
                </div>
                <table aria-label="Replacement totals by platform">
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
                <p>{!preview ? 'Totals count check marks across the sample.' : proposed.every((n,i)=>n===totals[i]) ? 'All totals stay the same.' : 'Changed cells show current → proposed totals.'}</p>
            </div>
        </div>
    {/if}
</dialog>
<style>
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
    .picker{display:grid;grid-template-columns:minmax(0,1fr) minmax(400px,1fr);gap:22px}
    .preview{min-width:0;font-variant-numeric:tabular-nums}
    .preview-title{font:600 17px/34px "Lyon Text Web",Georgia,serif;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;color:#254c6f}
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

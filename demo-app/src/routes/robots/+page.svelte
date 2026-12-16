<script>
    import { base } from '$app/paths';
    import Sampler from './Sampler.svelte';
    import data from './data.json';
    import { focusBots } from './pivot.js';
    import { tick } from 'svelte';
    import { label, partners } from './company.js';
    import { policy, matches, sampleCsv } from './sample.js';

    const {rows, bots, checks} = data;
    const companies = [...new Set([...rows.flatMap(r=>Object.keys(r.companies || {})), 'DeepSeek', 'xAI'])].sort();
    let directory;
    let sampler;
    async function searchPlatform(kind, company) {
        reset();
        query[kind.toLowerCase()] = 'Yes:' + company;
        directory.open = true;
        await tick();
        directory.querySelector('select[name="'+kind+'"]').focus({preventScroll:true});
        directory.scrollIntoView({block:'start'});
    }
    const popular = ['GPTBot','ClaudeBot','Google-Extended','CCBot','OAI-SearchBot','ChatGPT-User',
        'Claude-SearchBot','Claude-User','PerplexityBot','Applebot-Extended','Meta-ExternalAgent','Bytespider','Amazonbot'];
    const ordered = [...new Set([...popular.filter(b => bots.includes(b)), ...focusBots, ...bots])];
    const date = Object.values(checks).map(c => c.at).sort().at(-1).slice(0,10);
    const tracked = rows.filter(r => r.names.length).length;
    const readable = rows.filter(r => checks[r.host]?.rules).length;
    const unmapped = rows.filter(r => !r.host).length;
    const condition = bot => ({bot, status:'', named:false});
    const defaults = () => ({search:'', source:'', deal:'', lawsuit:'', direct:false, filters:[condition('GPTBot')]});
    let query = $state(defaults());
    let all = $state(false);
    let page = $state(0);
    let saved = $state.raw([]);
    let onlySaved = $state(false);
    const size = 30;
    const columns = $derived([...new Set([...query.filters.map(f=>f.bot), ...(all ? ordered : ordered.slice(0,8))])]);
    const results = $derived(rows.filter(r => (!onlySaved || saved.includes(r)) && matches(r, checks[r.host], query)));
    const pages = $derived(Math.max(1,Math.ceil(results.length/size)));
    const current = $derived(Math.min(page,pages-1));
    const visible = $derived(results.slice(current*size,(current+1)*size));
    function reset() {
        query = defaults();
        page = 0;
        onlySaved = false;
        all = false;
    }
    function download(list) {
        exportText(sampleCsv(list, checks, ordered), 'publisher-robots');
    }
    function exportText(csv, prefix) {
        const url = URL.createObjectURL(new Blob([csv], {type:'text/csv;charset=utf-8'}));
        const link = document.createElement('a');
        link.href = url;
        link.download = prefix + '-' + date + '.csv';
        link.click();
        setTimeout(()=>URL.revokeObjectURL(url), 1000);
    }
</script>

<svelte:head><title>AI Crawlers, Deals and Lawsuits</title></svelte:head>
<main>
    <header>
        <h1 class="main-title">AI Crawlers, Deals and Lawsuits</h1>
    </header>

    <Sampler bind:this={sampler} {searchPlatform} {rows} {checks} {ordered} {results} {saved} {download} {exportText}/>
    <details class="directory" bind:this={directory}><summary>Explore all {rows.length.toLocaleString()} publications</summary>
    <section aria-label="Sample filters"  oninput={()=>page=0} onchange={()=>page=0}>
        <div class="line">
            <label class="search">Publisher or domain<input type="search" placeholder="Search names and hosts" bind:value={query.search}/></label>
            <label>Source<select bind:value={query.source}><option value="">All sources</option>
                {#each ['Tracker','Both','Palewire only'] as s}<option>{s}</option>{/each}
            </select></label>
            {#each ['Deal','Lawsuit'] as kind}
                <label>{kind==='Deal'?'Deal with':'Lawsuit involving'}
                    <select class="platform" name={kind} bind:value={query[kind.toLowerCase()]}>
                        <option value="">Any status</option>
                        <option value="Yes">Any platform</option>
                        <option value="No">None recorded</option>
                        <optgroup label={kind+' recorded'}>
                            {#each companies as company}
                                <option value={'Yes:'+company}>{label(company)}</option>
                            {/each}
                        </optgroup>
                        <optgroup label={'No recorded '+kind.toLowerCase()}>
                            {#each companies as company}
                                <option value={'No:'+company}>No · {label(company)}</option>
                            {/each}
                        </optgroup>
                    </select>
                </label>
            {/each}
            <label class="inline"><input type="checkbox" bind:checked={query.direct}/>Count named parties only</label>
        </div>
        {#each query.filters as f,i}
            <div class="line rule">
                <label>{i?'And crawler':'Crawler'}<select bind:value={f.bot}>
                    {#each ordered as bot}<option>{bot}</option>{/each}
                </select></label>
                <label>Rule status<select bind:value={f.status}><option value="">Any status</option>
                    {#each ['Readable','Blocked','Partial','Open','Missing','Unknown','Unmapped'] as status}<option>{status}</option>{/each}
                </select></label>
                <label class="inline"><input type="checkbox" bind:checked={f.named}/>Explicitly names this crawler</label>
                {#if i}<button onclick={()=>{query.filters.splice(i,1);page=0}}>Remove</button>{/if}
            </div>
        {/each}
        <div class="line rule">
            <button onclick={()=>query.filters.push(condition(ordered.find(b=>!query.filters.some(f=>f.bot===b)) || ordered[0]))}>+ Add crawler</button>
            <button onclick={reset}>Reset filters</button>
            <label class="inline"><input type="checkbox" bind:checked={all}/>Show all {bots.length} columns</label>
        </div>
    </section>

    <div class="line bar">
        <strong aria-live="polite">{results.length.toLocaleString()} matches</strong>
        <button class="primary" disabled={!results.length} onclick={()=>download(results)}>Export matches ↓</button>
        <label class="inline"><input type="checkbox" bind:checked={onlySaved} onchange={()=>page=0}/>Selected only ({saved.length})</label>
        <button disabled={!saved.length} onclick={()=>download(saved)}>Export selected ↓</button>
        {#if saved.length}<button onclick={()=>{saved=[];onlySaved=false}}>Clear selection</button>{/if}
    </div>
    <p class="note">Results use the current tracker and must match every filter. * marks an affected publication. No means no matching record was found.</p>
    {#if results.length}
        {#key current}
        <div class="scroll">
            <table>
                <thead><tr><th>Publisher</th><th>Deals with</th><th>Lawsuits involving</th><th>Source</th>
                    {#each columns as bot}<th>{bot}</th>{/each}
                </tr></thead>
                <tbody>
                    {#each visible as r (r)}
                        {@const check = checks[r.host]}
                        <tr>
                            <th scope="row"><label class="publisher"><input type="checkbox" checked={saved.includes(r)} onchange={e=>saved=e.currentTarget.checked ? [...saved,r] : saved.filter(item=>item!==r)}/>{r.name}</label>
                                <button class="add" onclick={()=>sampler.addPublication(r)}>+ Add</button>
                                {#if r.host}<a href={'https://'+r.host+'/robots.txt'} target="_blank" rel="noreferrer">{r.host} ↗</a>
                                {:else}<small>No domain</small>{/if}
                            </th>
                            {#each ['Deal','Lawsuit'] as type}
                                <td class="companies">
                                    {#each partners(r,type,query.direct) as company}
                                        <div class:linked={query[type.toLowerCase()]==='Yes:'+company}>
                                            {label(company)}{r.companies[company][type]==='Affected'?'*':''}
                                        </div>
                                    {:else}—{/each}
                                </td>
                            {/each}
                            <td>{r.site ? (r.names.length?'Both':'Palewire only') : 'Tracker'}
                                <small>{check?.issue ? check.issue+' '+(check.code||'') : r.match || 'Unmapped'}</small>
                            </td>
                            {#each columns as bot}
                                {@const [value,basis] = policy(check,bot)}
                                <td><span data-status={value}>{value}</span><small>{check?.rules ? basis : ''}</small></td>
                            {/each}
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        {/key}
        <div class="line pager">
            <button disabled={!current} onclick={()=>page=current-1}>← Previous</button>
            Page {current+1} of {pages}
            <button disabled={current===pages-1} onclick={()=>page=current+1}>Next →</button>
        </div>
    {:else}
        <p>No publishers match this combination. <button onclick={reset}>Show all publishers</button></p>
    {/if}
    </details>
    <details>
        <summary>Methodology and coverage</summary>
        <p>The {date} snapshot covers {tracked.toLocaleString()} tracker entries and {(rows.length-tracked).toLocaleString()} additional Palewire sites. Of these, {readable.toLocaleString()} have readable rules, {(rows.length-readable-unmapped).toLocaleString()} have missing or unknown rules and {unmapped} have no mapped domain.</p>
        <p>The <a href={base+'/'}>tracker</a> snapshot includes named organizations, grant recipients and affected publications. Named means the organization appears directly in the record. Affected links a publication to a record, often through its owner. Each flag summarizes all recorded events, including past lawsuits. A dash means no corresponding tracker record was found.</p>
        <p>We matched <a href="https://palewi.re/docs/news-homepages/sources.html">Palewire sites</a> by normalized name and mapped domain. Palewire only means no match was found. Names and host mappings may need review. Several publications can share one host. Company sites can differ from their publications. Check domains before sampling.</p>
        <p>We checked HTTPS /robots.txt once per host. The <a href="https://github.com/ai-robots-txt/ai.robots.txt">AI.robots.txt list</a> includes crawlers, assistants and product controls. We also check Bingbot, Googlebot and Grok from the supplied sample. Named groups match a token ignoring case and override the general * group. No match means neither applies. We combine repeated groups and summarize Allow and Disallow patterns across the host, without testing individual article URLs.</p>
        <p><b>Blocked</b> means a sitewide disallow with no allow exceptions. <b>Partial</b> means path restrictions or mixed rules. <b>Open</b> means no matching restriction. These labels describe published rules, not observed traffic or licensing terms. <b>Missing</b> indicates HTTP 404 or 410. <b>Unknown</b> covers other failures or unusable responses. <b>Unmapped</b> means we have no assigned host.</p>
    </details>

</main>

<style>
    main {max-width:1130px;margin:auto;padding:0 clamp(15px,4vw,56px) 60px;color:#222;font:14px/1.45 "Graphik Web",Helvetica,Arial,sans-serif;--border:#ddd;--navy:#254c6f}
    header {padding:14px 0 12px}
    header h1.main-title {width:auto;margin:7px 0 0;color:var(--navy);font-size:clamp(30px,4.8vh,42px)}
    @media(min-width:850px) and (max-height:940px){header{padding:10px 0}header h1.main-title{margin:0;font-size:clamp(30px,4.2vh,38px)}}
    .line {display:flex;flex-wrap:wrap;align-items:center;gap:12px}
    a,summary {color:var(--navy);text-underline-offset:3px}
    details {border-top:1px solid var(--border)}
    details p {max-width:790px}
    summary {cursor:pointer;font-weight:500;padding:12px 0}
    section {background:white;padding:14px 0}
    section .line {align-items:end}
    .search {flex:1;min-width:190px}
    label {display:grid;gap:5px;font-weight:bold;font-size:14px;max-width:100%}
    button,input,select {font:inherit;accent-color:var(--navy)}
    button,select,input[type=search] {background:white;color:var(--navy);border:1px solid #9badba;border-radius:4px;padding:8px 12px;min-height:38px;box-sizing:border-box;max-width:100%;min-width:0}
    select {font-weight:400;width:145px}
    .rule select {width:235px}
    .rule {margin-top:12px}
    .inline,.publisher {display:flex;align-items:center;gap:7px;min-height:38px}
    .publisher {min-height:0;align-items:baseline}
    input[type=checkbox] {width:16px;height:16px;margin:0;flex-shrink:0}
    button {font-weight:bold;font-size:14px;cursor:pointer}
    button:disabled {opacity:.5;cursor:default}
    .primary,button:hover:enabled {background:var(--navy);color:white}
    .bar {margin:25px 0 8px}
    .bar strong {font:700 24px Georgia,serif;margin-right:auto}
    .note,small {font-size:13px;color:#536779}
    .scroll {max-height:70vh;overflow:auto;border:1px solid var(--border)}
    table {border-spacing:0;border-collapse:separate;font-size:14px;text-align:left;width:100%}
    th,td {white-space:nowrap;border-bottom:1px solid #dee5ea;background:white;padding:12px;text-align:left}
    tbody tr:nth-child(even)>* {background:#f6f8fa}
    tbody tr:hover>* {background:#eef5fa}
    th:first-child {position:sticky;left:0;z-index:1;min-width:clamp(140px,22vw,275px);max-width:clamp(140px,22vw,275px);white-space:normal;overflow-wrap:anywhere;border-right:1px solid var(--border)}
    thead th {background:var(--navy);color:white;position:sticky;top:0;z-index:2}
    thead th:first-child {z-index:3}
    button.add{font-size:12px;min-height:0;padding:3px 5px;border:0;color:var(--navy);background:transparent;margin-left:17px}
    th a,th small {font-size:12px;font-weight:400;margin-left:23px}
    .platform {width:190px}
    .companies {font-size:13px;line-height:1.6}
    .linked {font-weight:bold;color:#254f74;background:#e6f2fa;padding:0 4px}
    small {display:block;margin-top:4px;font-size:12px}
    td span {display:inline-block;padding:3px 7px;border-radius:3px;background:#e7ebef;color:#4b5b69;font-weight:bold}
    [data-status=Blocked] {color:#912b22;background:#fbe5de}
    [data-status=Partial] {color:#75500c;background:#fff0c8}
    [data-status=Open] {color:#10604e;background:#daf2e8}
    .pager {justify-content:center;margin-top:16px}
    @media(max-width:600px){section label:not(.inline),select,.rule select{width:100%}td,th{padding:8px}.bar strong{width:100%}}
</style>

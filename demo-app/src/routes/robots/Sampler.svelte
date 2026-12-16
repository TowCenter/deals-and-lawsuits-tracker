<script>
    import { balancePlatforms } from './platformBalance.js';
    import { samplingColumns, platformRow, focusBots, pivotPlatforms } from './pivot.js';
    import Pivot from './Pivot.svelte';
    import { untrack } from 'svelte';
    import { originalCsv, publicationName, startingSample, original, platformCsv, statuses } from './balance.js';
    import { tokens, label, ownerOf, partners, relationshipGroup, qualifies, companyCsv, link } from './company.js';
    import { policy } from './sample.js';

    let {searchPlatform, rows, checks, ordered, results, saved, download, exportText} = $props();
    let pivotSource = $state('original');
    let extended = $state(false);
    let chosen = $state([...focusBots]);
    const columns = $derived(samplingColumns(extended));
    let total = $state(original.length);
    const criterion = (kind, company='OpenAI') => ({kind,company,value:'',bot:tokens[company]?.[0] || 'GPTBot',named:false});
    const initial = () => ['Deal','Lawsuit','Robots'].map(kind=>criterion(kind));
    let rules = $state(initial());
    const company = $derived(rules[0].company);
    const suitCompany = $derived(rules[1].company);
    const bot = $derived(rules[2].bot);
    const robotRules = $derived(rules.filter(rule=>rule.kind==='Robots'));
    const allBots = $derived([...ordered,'Bingbot']);
    function setProvider(rule,provider) {
        rule.company=provider;
        if (provider) rule.bot=tokens[provider][0];
    }
    let direct = $state(false);
    let source = $state('sites');
    let selected = $state.raw(untrack(()=>startingSample(rows)));
    let pins = $state.raw([]);
    let matrix = $state();
    let settings = $state(false);
    let panel = $state('Sample');
    let showSupply = $state(false);
    const filterCount = $derived(rules.filter(r=>r.value || r.named).length);
    let search = $state('');

    let notice = $state('');
    const companies = $derived([...new Set(rows.flatMap(r=>Object.keys(r.companies || {})))].sort());
    const sites = $derived(rows.filter(r=>r.site));
    const base = $derived(source==='sites' ? sites : source==='filtered' ? results : rows);
    const eligible = r => qualifies(r,checks[r.host],rules,direct);
    const pool = $derived(base.filter(r=>checks[r.host]?.rules && eligible(r)));
    const conflicts = $derived(pins.filter(r=>!pool.includes(r)));
    const matching = $derived(selected.filter(eligible));
    const capacity = $derived(new Set([...pool,...pins].map(r=>r.host)).size);
    const group = r => relationshipGroup(r,company,suitCompany,direct);
    const status = r => policy(checks[r.host],bot)[0];

    const used = $derived(new Set(selected.map(r=>r.host)));
    const candidates = $derived(pool.filter(r=>!used.has(r.host)));
    const options = $derived(candidates.filter(r=>[r.name,r.host,r.site?.name].join(' ').toLowerCase().includes(search.trim().toLowerCase())));
    const invalid = $derived(!Number.isInteger(total) || total<1 || total<pins.length);
    function swap(previous,next) {
        selected=selected.map(r=>r===previous ? next : r);
        pins=[...pins.filter(r=>r!==previous),next];
        search='';
        notice='';
    }
    function closePicker() {
        search='';
    }
    function draw() {
        const values = row => platformRow(row,columns,pivotSource,checks,direct,chosen).cells.map(c=>c[0]);
        const next = balancePlatforms(pool,pins,total,values);
        // Preserve the positions of pinned rows wherever the new size allows.
        const free = next.slice(pins.length);
        const retained = selected.slice(0,next.length).filter(r=>pins.includes(r));
        const fill = [...pins.filter(r=>!retained.includes(r)),...free];
        let index=0;
        selected=next.map((_,i)=>retained.includes(selected[i]) ? selected[i] : fill[index++]);
        closePicker();
        notice=selected.length<total ? 'Pool exhausted. Broaden the source or reduce the target.' : '';
    }
    function pin(r) {
        pins=pins.includes(r) ? pins.filter(p=>p!==r) : [...pins,r];
    }
    function choose(r) {
        selected=[...selected,r];
        pins=[...pins,r];
        closePicker();
        notice=selected.length>total ? 'Above target. Redraw to keep pinned choices and refill the remaining places.' : '';
    }
    function importSaved() {
        closePicker();
        let skipped=0;
        for (const r of saved) {
            if (selected.includes(r)) {
                if (!pins.includes(r)) pin(r);
            } else if (!r.host || selected.some(p=>p.host===r.host)) skipped++;
            else choose(r);
        }
        notice=skipped ? skipped+' skipped because the host is missing or already selected.' : '';
    }
    function loadOriginal() {
        pivotSource='original';
        extended=false;
        chosen=[...focusBots];
        selected=startingSample(rows);
        rules=initial();
        direct=false;
        source="sites";
        pins=[];
        total=original.length;
        closePicker();
        notice='Original publication list and 2026 values restored. Pin any you want to keep before redrawing.';
    }
    function remove(r) {
        selected=selected.filter(p=>p!==r);
        pins=pins.filter(p=>p!==r);

        notice='';
    }
</script>

<section aria-label="Balanced sample">
    <div class="controls toolbar">
        <label>Sample size<input type="number" min="1" step="1" bind:value={total}/></label>
        <button class="primary" disabled={invalid || !capacity} onclick={draw}>Balance sample</button>
        <span class="stats" aria-live="polite">{selected.length} selected · {pins.length} pinned</span>
        <button class="text" aria-expanded={settings} onclick={()=>settings=!settings}>{settings?'Close settings':'Settings'}{filterCount?' ('+filterCount+')':''}</button>
        <button disabled={!selected.length} onclick={()=>matrix.exportGrid()}>Export table ↓</button>
        {#if saved.length}<button onclick={importSaved}>Pin table selections ({saved.length})</button>{/if}
    </div>
    {#if conflicts.length}<p class="warning">Kept outside the current pool · {conflicts.map(publicationName).join(', ')}</p>{/if}
    {#if invalid}<p class="warning">Choose a whole number of at least {Math.max(1,pins.length)} to include your pins.</p>
    {:else if total>capacity}<p class="warning">Only {capacity} distinct hosts are available. The draw will use all of them.</p>{/if}

    {#if settings}
    <div class="settings">
        <label class="section-picker">Settings
            <select bind:value={panel}>
                {#each ['Sample','Company filters','Crawlers','Publications','Exports'] as name}<option>{name}</option>{/each}
            </select>
        </label>
        {#if panel==='Sample'}
        <div class="controls">
        <label>Publication pool<select bind:value={source}>
            <option value="sites">Palewire publications</option>
            <option value="all">All mapped sites</option>
            <option value="filtered">Table matches below</option>
        </select></label>
        <label>Data<select bind:value={pivotSource}>
            <option value="original">Original sample + additions</option>
            <option value="current">Current snapshot</option>
        </select></label>
        <label>Platforms<select bind:value={extended}>
            <option value={false}>Original six</option>
            <option value={true}>All ten</option>
        </select></label>
        <button onclick={loadOriginal}>Restore original {original.length}</button>
        </div>
        <label class="check"><input type="checkbox" bind:checked={showSupply}/>Show available hosts in the table</label>
        <label class="check"><input type="checkbox" bind:checked={direct}/>Named parties only</label>
        <p>{capacity.toLocaleString()} hosts available including pins · {matching.length} of {selected.length} match company filters</p>
    <p class="hint">Balance sample keeps pins and fills remaining places from distinct hosts with readable rules. It aims for an even split between Yes and No match in each visible company’s Robots, Deal and Lawsuit columns. Rare relationships, filters and pins can limit the split. Unknowns count toward neither side.</p>

        <p class="hint">For the original 2026 data, a blank crawler list counts as no match. The Los Angeles Times entry preserves ClaudeBot under OpenAI as supplied.</p>
        {:else if panel==='Company filters'}
        <p>Choose the company for each relationship and crawler separately. Unpinned publications must match all active filters.</p>
        {#each rules as rule,i}
            <div class="controls line">
                {#if rule.kind==='Robots'}
                    <label>Robots.txt company
                        <select value={rule.company} onchange={e=>setProvider(rule,e.currentTarget.value)}>
                            <option value="">All tokens</option>
                            {#each Object.keys(tokens) as c}<option value={c}>{label(c)}</option>{/each}
                        </select>
                    </label>
                    <label>Crawler or control
                        <select bind:value={rule.bot}>
                            {#each tokens[rule.company] || allBots as b}<option>{b}</option>{/each}
                        </select>
                    </label>
                    <label>Rule
                        <select bind:value={rule.value}><option value="">Any readable</option>
                            {#each statuses as state}<option>{state}</option>{/each}
                        </select>
                    </label>
                    <label class="check"><input type="checkbox" bind:checked={rule.named}/>Explicit rule only</label>
                {:else}
                    <label>{rule.kind==='Deal'?'Deal with':'Lawsuit involving'}
                        <select bind:value={rule.company}><option value="">Any AI company</option>
                            {#each companies as c}<option value={c}>{label(c)}</option>{/each}
                        </select>
                    </label>
                    <label>{rule.kind} recorded
                        <select bind:value={rule.value}><option value="">Either</option><option>Yes</option><option>No</option></select>
                    </label>
                {/if}
                {#if i>2}<button onclick={()=>rules.splice(i,1)}>Remove condition</button>{/if}
            </div>
        {/each}
        <div class="controls">
            {#each ['Deal','Lawsuit','Robots'] as kind}
                <button onclick={()=>rules.push(criterion(kind,'Perplexity'))}>+ {kind==='Robots'?'Crawler':kind}</button>
            {/each}
            <button onclick={()=>rules=initial()}>Reset conditions</button>
        </div>
        <p class="hint">These conditions only narrow the pool. The draw balances all visible companies. No means no matching tracker record. A general robots.txt rule applies when a token has no named rule.</p>
        {:else if panel==='Crawlers'}
            <p>Robots is checked for at least one sitewide block. Partial restrictions alone show an empty outline. {direct?'Only named parties count.':'Named and affected publications count.'} Copilot uses Microsoft and Gemini uses Google.</p>
            {#each pivotPlatforms.filter(p=>!['Perplexity','Grok'].includes(p[0])) as platform}
                <div class="controls">
                    <b>{platform[1]}</b>
                    {#each platform[2] as token}
                        <label class="check"><input type="checkbox" bind:group={chosen} value={token} onchange={()=>detail=''}/>{token}</label>
                    {/each}
                </div>
            {/each}
            <button onclick={()=>{chosen=[...focusBots];detail=''}}>Restore supplied crawlers</button>
        {:else if panel==='Publications'}
            <input class="find" type="search" aria-label="Find a publication" placeholder="Search publications or hosts" bind:value={search}/>
            {#if search.trim()}
                <div class="options">
                    {#each options.slice(0,30) as r}
                        <button onclick={()=>choose(r)}>{r.name} · {r.host}<small>{group(r)} · {status(r)} · Add and pin</small></button>
                    {:else}
                        <p>No match. Try another name or pool.</p>
                    {/each}
                </div>
                {#if options.length>30}<small>Showing 30 of {options.length}. Type to narrow the list.</small>{/if}
                <button onclick={closePicker}>Cancel</button>
            {:else}
                <p>Pin a publication before drawing or use Replace in the platform table. Pinned choices survive redraws and pool changes.</p>
            {/if}
        {#if selected.length}
        <button onclick={()=>{selected=[];pins=[];notice='';closePicker()}}>Clear sample</button>
        <p>Each row lists all companies in the current tracker for this publication. Affected publications are marked with *. Changing conditions highlights matches in the existing sample until you redraw.</p>
        <div class="scroll list">
            <table>
                <thead><tr><th>Publication</th><th>Deals with</th><th>Lawsuits involving</th>
                    {#each robotRules as rule}<th>{ownerOf(rule.bot) || 'Crawler'}<small>{rule.bot}</small></th>{/each}<th>Choices</th></tr></thead>
                <tbody>
                    {#each selected as r (r)}
                        <tr>
                            <th>{publicationName(r)}<small><a href={'https://'+r.host+'/robots.txt'} target="_blank" rel="noreferrer">{r.host} ↗</a></small>
                                {#if !eligible(r)}<small class="warning">Outside conditions</small>{/if}
                            </th>
                            {#each ['Deal','Lawsuit'] as kind}
                                <td class="companies">
                                    {#each partners(r,kind,direct) as c}
                                        <span class:focus={c===(kind==='Deal'?company:suitCompany)}>{c}{link(r,kind,c,direct)==='Affected'?'*':''}</span>
                                    {:else}—{/each}
                                </td>
                            {/each}
                            {#each robotRules as rule}
                                {@const [value,basis] = policy(checks[r.host],rule.bot)}
                                <td><b class:warning={value==='Blocked'}>{value}</b><small>{basis}</small></td>
                            {/each}
                            <td>
                                <button class:primary={pins.includes(r)} onclick={()=>pin(r)}>{pins.includes(r)?'Unpin':'Pin'}</button>
                                <button onclick={()=>matrix.replace(r)}>Replace</button>
                                <button onclick={()=>remove(r)}>Remove</button>
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        {/if}
        {:else if panel==='Exports'}
        <div class="controls">
            <button onclick={()=>exportText(originalCsv(),'original-sample')}>Original data CSV ↓</button>
            {#if selected.length}
            <button onclick={()=>download(selected)}>Publisher CSV ↓</button>
            <button onclick={()=>exportText(companyCsv(selected,checks,companies,direct),'company-crawler-sample')}>Company × crawler CSV ↓</button>
            <button onclick={()=>exportText(platformCsv(selected,checks,direct,company,bot,suitCompany),'platform-sample')}>10-platform CSV ↓</button>
            {/if}
        </div>
        <p class="hint">The 10-platform CSV keeps the original 2025 and 2026 columns alongside current checks. New publications have blank historical fields. Product variants share a company. Tokens include assistants and product controls. Export before leaving the page.</p>
        {/if}
    </div>
    {/if}
    {#if notice}<p aria-live="polite">{notice}</p>{/if}
    {#if selected.length}
        <Pivot {searchPlatform} bind:source={pivotSource} bind:chosen bind:extended {showSupply} {selected} {checks} {direct} {exportText} {pins} {pin} {swap} {pool} bind:this={matrix}/>
    {/if}
</section>
<style>
    section{color:#222;font:inherit}
    .controls{display:flex;align-items:flex-end;gap:14px;flex-wrap:wrap;margin:12px 0}
    .toolbar{border-block:1px solid #ccc;padding:8px 0;margin:0}
    .stats{font-size:13px;color:#555;align-self:center;margin:16px auto 0 0}
    .text{border:none;text-decoration:underline;text-underline-offset:3px;font-weight:400}
    .text:hover{background:white;color:#111}
    .settings{border-bottom:1px solid #ccc;padding:16px 0}
    .section-picker{display:flex;align-items:center;gap:12px;margin-bottom:12px}
    .settings p{max-width:820px;font-size:13px}
    .toolbar label{display:flex;align-items:center;gap:8px}
    .toolbar{align-items:center}
    .toolbar .stats{margin:0 auto 0 0}
    label{display:grid;gap:5px;font-weight:500;font-size:13px;max-width:100%}
    .check{display:flex;align-items:center;gap:6px;margin-top:8px}
    input,button,select{font:inherit;accent-color:#254c6f}
    button,select,input:not([type=checkbox]){border:1px solid #bbb;border-radius:2px;background:white;color:#254c6f;padding:8px;max-width:100%;min-width:0;box-sizing:border-box}
    input[type=number]{width:95px}
    select{width:210px}
    button{cursor:pointer;font-weight:600}
    button.primary,button:hover{color:white;background:#254c6f}
    button:disabled{opacity:.55;cursor:default}
    .scroll,.options{overflow:auto;margin-top:12px;background:white}
    .list{max-height:540px}
    .list a{color:#245a80;text-decoration:underline}
    .list thead small{color:#fff}
    .list th:first-child{position:sticky;left:0;background:white;z-index:1}
    .list thead th{z-index:2}
    .list thead th:first-child{background:#254c6f;z-index:3}
    .companies{white-space:normal;min-width:145px;max-width:285px}
    .companies span{display:inline-block;white-space:nowrap;padding:2px 5px;margin:2px;background:#edf2f6;border-radius:3px}
    .companies span.focus{background:#cce7f7;color:#154466;font-weight:bold}
    .line{border-bottom:1px solid #e4e9ee;padding-bottom:10px}
    .line select{width:190px}
    table{border-collapse:separate;border-spacing:0;width:100%;font-size:14px;text-align:left}
    th,td{white-space:nowrap;padding:8px;border-bottom:1px solid #dde4e9}
    thead th{position:sticky;top:0;background:#254c6f;color:white}

    small,.hint{display:block;font-size:13px;color:#536779;font-weight:400}
    @media(max-width:620px){.toolbar{gap:9px}.stats{margin-top:0}select{width:175px}}
    .warning{color:#932c24}
    .find,.options button{width:100%;text-align:left;margin-top:10px}
    .options{max-height:220px;margin-bottom:10px}
    .options button:hover small{color:white}

</style>

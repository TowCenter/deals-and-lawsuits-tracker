<script>
    import { balancePlatforms } from './platformBalance.js';
    import { samplingColumns, platformRow, focusBots, pivotPlatforms } from './pivot.js';
    import Access from './Access.svelte';
    import {fourReplacements,accessPreset,accessBots,accessValues,accessCost,accessState,family,hostKey,newsOutlet,parent,repeatableRandom} from './access.js';
    import {onMount} from 'svelte';
    import Pivot from './Pivot.svelte';
    import { untrack } from 'svelte';
    import { originalCsv, publicationName, startingSample, original, platformCsv, statuses } from './balance.js';
    import { tokens, label, ownerOf, partners, qualifies, companyCsv, link } from './company.js';
    import { policy } from './sample.js';

    let {searchPlatform, rows, checks, ordered, results, saved, download, exportText} = $props();
    let pivotSource = $state('original');
    let extended = $state(false);
    let chosen = $state([...focusBots]);
    let access=$state(false);
    let news=$state(false);
    let unique=$state(false);
    const key=$derived(unique?family:hostKey);
    const columns = $derived(samplingColumns(extended || access));
    const hasEvidence=r=>accessBots.some(b=>['Blocked','Open'].includes(accessState(checks[r.host],b)));
    const inScope=r=>(!news || newsOutlet(r)) && (!access || hasEvidence(r));
    const blockedReason=(r,list)=>{
        if(news && !newsOutlet(r)) return 'Outside newsroom filter';
        if(access && !hasEvidence(r)) return 'No named block or open rule';
        if(r.host && list.some(p=>p.host===r.host)) return 'Host already selected';
        if(unique && list.some(p=>key(p)===key(r))) return 'Already represented · '+parent(r);
        return '';
    };
    function accessMode(enabled) {
        access=enabled;
        if(enabled) {
            news=unique=extended=true;
            chosen=[...accessBots];
            pivotSource='current';
        }
    }
    onMount(()=>{
        const retain=location.hash==='#retain-original';
        if(location.hash==='#four-replacements') {
            accessMode(true);
            const sample=fourReplacements(startingSample(rows),pool,checks);
            excluded=sample.excluded;
            pins=sample.pins;
            selected=sample.selected;
        } else if(retain || location.hash==='#crawler-sample') {
            accessMode(true);
            excluded=rows.filter(r=>r.name==='Associated Press');
            draw(true,retain);
            if(retain) pins=selected.filter(r=>original.includes(r.name));
        }
    });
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
    let source = $state('all');
    let selected = $state.raw(untrack(()=>startingSample(rows)));
    let pins = $state.raw([]);
    let excluded = $state.raw([]);
    let exclusionSearch = $state('');
    const allowed = $derived(rows.filter(row=>!excluded.includes(row)));
    const exclusionMatches = $derived.by(()=>{
        const term=exclusionSearch.trim().toLowerCase();
        return term ? allowed.filter(row=>[publicationName(row),row.name,row.host,...row.names]
            .some(name=>name?.toLowerCase().includes(term))).slice(0,12) : selected;
    });
    function exclude(row) {
        if(pins.includes(row) || excluded.includes(row)) return;
        excluded=[...excluded,row];
        if(edits.some(e=>e.row===row)) edits=[];
        exclusionSearch='';
        notice='';
    }
    function restore(row) {
        excluded=excluded.filter(r=>r!==row);
        notice='';
    }
    let matrix = $state();
    let settings = $state(false);
    let panel = $state('Sample');
    let showSupply = $state(false);
    const filterCount = $derived(rules.filter(r=>r.value || r.named).length);
    let edits = $state.raw([]);
    export function addPublication(row) {
        matrix.addPublication(row);
    }
    let notice = $state('');
    const companies = $derived([...new Set(rows.flatMap(r=>Object.keys(r.companies || {})))].sort());
    const sites = $derived(rows.filter(r=>r.site));
    const base = $derived(source==='sites' ? sites : source==='filtered' ? results : rows);
    const eligible = r => !excluded.includes(r) && inScope(r) && qualifies(r,checks[r.host],rules,direct);
    const pool = $derived(base.filter(r=>checks[r.host]?.rules && eligible(r)));
    const conflicts = $derived(pins.filter(r=>!pool.includes(r)));
    const matching = $derived(selected.filter(eligible));
    const capacity = $derived(pins.length+new Set(pool.filter(r=>!pins.some(p=>key(p)===key(r))).map(key)).size);
    const duplicates=$derived(unique ? selected.filter((r,i)=>selected.findIndex(p=>key(p)===key(r))!==i) : []);
    const outside=$derived(selected.filter(r=>!pins.includes(r) && !inScope(r)));
    const invalid = $derived(!Number.isInteger(total) || total<1 || total<pins.length);
    function swap(previous,next,lock=true) {
        selected=selected.map(r=>r===previous ? next : r);
        if(lock) pins=[...pins.filter(r=>r!==previous),next];
        edits=[];
        notice='';
    }
    function draw(repeatable=false,retain=false) {
        const values = row => {
            const cells=platformRow(row,columns,pivotSource,checks,direct,chosen).cells.map(c=>c[0]);
            return access?accessValues(checks[row.host],cells):cells;
        };
        const preset=repeatable===true && access && !pins.length ? accessPreset(pool,retain) : null;
        const next = preset ?? balancePlatforms(pool,pins,total,values,key,access?accessCost:null,repeatable===true?repeatableRandom():Math.random);
        // Preserve the positions of pinned rows wherever the new size allows.
        const free = next.slice(pins.length);
        const retained = selected.slice(0,next.length).filter(r=>pins.includes(r));
        const fill = [...pins.filter(r=>!retained.includes(r)),...free];
        let index=0;
        selected=next.map((_,i)=>retained.includes(selected[i]) ? selected[i] : fill[index++]);
        edits=[];
        notice=selected.length<total ? 'Pool exhausted. Broaden the source or reduce the target.' : '';
    }
    function pin(r) {
        pins=pins.includes(r) ? pins.filter(p=>p!==r) : [...pins,r];
    }
    function choose(r) {
        if(excluded.includes(r) || selected.includes(r) || blockedReason(r,selected)) return;
        edits=[...edits,{row:r,previousSize:total}];
        selected=[...selected,r];
        pins=[...pins,r];
        total=Math.max(total || 0,selected.length);
        notice='';
    }
    function undoEdit() {
        const edit=edits.at(-1);
        if(edit.restore) {
            edit.restore();
            edits=edits.slice(0,-1);
            return;
        }
        const {row,previousSize}=edits.at(-1);
        if(total===selected.length) total=previousSize;
        selected=selected.filter(r=>r!==row);
        pins=pins.filter(r=>r!==row);
        edits=edits.slice(0,-1);
    }
    function importSaved() {
        edits=[];
        let skipped=0;
        for (const r of saved) {
            if(excluded.includes(r)) skipped++;
            else if (selected.includes(r)) {
                if (!pins.includes(r)) pin(r);
            } else if (!r.host || blockedReason(r,selected)) skipped++;
            else choose(r);
        }
        notice=skipped ? skipped+' skipped due to exclusions, filters or duplicate groups.' : '';
    }
    function loadOriginal() {
        access=news=unique=false;
        pivotSource='original';
        extended=false;
        chosen=[...focusBots];
        selected=startingSample(allowed);
        rules=initial();
        direct=false;
        source="all";
        pins=[];
        total=original.length;
        edits=[];
        notice=selected.length<original.length ? 'Restored the original publications except those excluded. Use Add publication to fill open places.' : 'Original publication list and 2026 values restored. Pin any you want to keep before redrawing.';
    }
    function remove(r,fromDialog=false) {
        const index=selected.indexOf(r);
        if(index<0 || pins.includes(r)) return;
        const previousSize=total;
        selected=selected.filter(row=>row!==r);
        total=selected.length;
        notice='';
        function restoreRow() {
            selected=[...selected.slice(0,index),r,...selected.slice(index)];
            total=previousSize;
        }
        if(fromDialog || excluded.includes(r)) edits=[];
        else edits=[...edits,{row:r,restore:restoreRow}];
        return restoreRow;
    }
</script>

<section aria-label="Balanced sample">
    <div class="controls toolbar">
        <label>Sample size<input type="number" min="1" step="1" bind:value={total}/></label>
        <button class="primary" disabled={invalid || !capacity} onclick={draw}>Balance sample</button>
        <button disabled={!selected.length} onclick={()=>matrix.suggest()}>Suggest a swap</button>
        <button onclick={()=>addPublication()}>+ Add publication</button>
        {#if edits.length}
            {@const last=edits.at(-1)}
            <button class="text" title={(last.restore?'Restore ':'Remove ')+publicationName(last.row)} onclick={undoEdit}>{last.restore?'Undo removal':'Undo add'}</button>
        {/if}
        <span class="stats" aria-live="polite">{selected.length} selected · {pins.length} pinned</span>
        {#if excluded.length}
            <button class="text" onclick={()=>{settings=true;panel='Exclusions'}}>{excluded.length} excluded</button>
        {/if}
        <button class="text" aria-expanded={settings} onclick={()=>settings=!settings}>{settings?'Close settings':'Settings'}{filterCount?' ('+filterCount+')':''}</button>
        <button disabled={!selected.length} onclick={()=>matrix.exportGrid()}>Export table ↓</button>
        {#if saved.length}<button onclick={importSaved}>Pin table selections ({saved.length})</button>{/if}
    </div>
    {#if duplicates.length}<p class="warning">Shared parent · {[...new Set(duplicates.map(parent))].join(', ')}. Balance sample keeps pins and limits new picks to one per group.</p>{/if}
    {#if outside.length}<p class="warning">Outside the current screen · {outside.map(publicationName).join(', ')}. Balance sample updates unpinned rows.</p>{/if}
    {#if conflicts.length}<p class="warning">{conflicts.length} pinned outside the current filters · {conflicts.map(publicationName).join(', ')}</p>{/if}
    {#if invalid && (selected.length || total!==0)}<p class="warning">Choose a whole number of at least {Math.max(1,pins.length)} to include your pins.</p>
    {:else if total>capacity}<p class="warning">Only {capacity} distinct choices are available. The draw will use all of them.</p>{/if}

    {#if settings}
    <div class="settings">
        <label class="section-picker">Settings
            <select bind:value={panel}>
                {#each ['Sample','Company filters','Crawlers','Publications','Exclusions','Exports'] as name}<option>{name}</option>{/each}
            </select>
        </label>
        {#if panel==='Sample'}
        <div class="controls">
        <label>Publication pool<select bind:value={source}>
            <option value="sites">Palewire publications</option>
            <option value="all">All mapped sites</option>
            <option value="filtered">Table matches below</option>
        </select></label>
        <label>Data<select disabled={access} bind:value={pivotSource}>
            <option value="original">Original sample + additions</option>
            <option value="current">Current snapshot</option>
        </select></label>
        <label>Platforms<select disabled={access} bind:value={extended}>
            <option value={false}>Original six</option>
            <option value={true}>All ten</option>
        </select></label>
        <button onclick={loadOriginal}>Restore original {original.length}</button>
        </div>
        <div class="controls">
            <label class="check"><input type="checkbox" checked={access} onchange={e=>accessMode(e.currentTarget.checked)}/>Compare blocked vs open across all platforms</label>
            <label class="check"><input type="checkbox" bind:checked={news}/>News outlets only</label>
            <label class="check"><input type="checkbox" bind:checked={unique}/>One per known parent</label>
        </div>
        <p class="hint">Use Balance sample to redraw. The newsroom screen uses Palewire categories and a selection of tracker outlets. Parent groups use recorded ownership, directory labels and selected corrections. Unmapped parents count separately by host. Pins are kept.</p>
        {#if access}<p>Favors more named open rules than blocks per crawler while keeping examples of both where possible. One or two deals and lawsuits per company are secondary goals where available. Duplicate products count once.</p>{/if}
        <p class="hint">Open a 20-publication sample in a new tab · <a href="#four-replacements" target="_blank" rel="noopener">Replace four originals</a> · <a href="#retain-original" target="_blank" rel="noopener">Keep six originals with more opens than blocks</a> · <a href="#crawler-sample" target="_blank" rel="noopener">Favor open rules</a></p>
        <label class="check"><input type="checkbox" bind:checked={showSupply}/>Show available hosts in the table</label>
        <label class="check"><input type="checkbox" bind:checked={direct}/>Named parties only</label>
        <p>{capacity.toLocaleString()} choices available including pins · {matching.length} of {selected.length} match filters</p>
    {#if !access}<p class="hint">Balance sample keeps pins and fills remaining places from distinct hosts with readable rules. It aims for an even split between Yes and No match in each visible company’s Robots, Deal and Lawsuit columns. Rare relationships, filters and pins can limit the split. Unknowns count toward neither side.</p>{/if}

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
            {#if access}<p>The access comparison uses all {accessBots.length} crawler tokens. Turn comparison off in Sample settings to customize them.</p>{:else}
            <p>Robots is checked for at least one sitewide block. Partial restrictions alone show an empty outline. {direct?'Only named parties count.':'Named and affected publications count.'} Copilot uses Microsoft and Gemini uses Google.</p>
            {#each pivotPlatforms.filter(p=>!['Perplexity','Grok'].includes(p[0])) as platform}
                <div class="controls">
                    <b>{platform[1]}</b>
                    {#each platform[2] as token}
                        <label class="check"><input type="checkbox" bind:group={chosen} value={token}/>{token}</label>
                    {/each}
                </div>
            {/each}
            <button onclick={()=>{chosen=[...focusBots]}}>Restore supplied crawlers</button>
            {/if}
        {:else if panel==='Publications'}
        <button onclick={()=>addPublication()}>+ Add publication</button>
        {#if selected.length}
        <button onclick={()=>{selected=[];pins=[];notice='';edits=[]}}>Clear sample</button>
        <p>Each row lists all companies in the current tracker for this publication. Affected publications are marked with *. Changing conditions highlights matches in the existing sample until you redraw.</p>
        <div class="scroll list">
            <table>
                <thead><tr><th>Publication</th><th>Deals with</th><th>Lawsuits involving</th>
                    {#each robotRules as rule}<th>{ownerOf(rule.bot) || 'Crawler'}<small>{rule.bot}</small></th>{/each}<th>Choices</th></tr></thead>
                <tbody>
                    {#each selected as r (r)}
                        <tr>
                            <th>{publicationName(r)}<small>{#if r.host}<a href={'https://'+r.host+'/robots.txt'} target="_blank" rel="noreferrer">{r.host} ↗</a>{:else}No domain{/if}</small>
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
                                <button disabled={pins.includes(r)} onclick={()=>remove(r)}>Remove</button>
                            </td>
                        </tr>
                    {/each}
                </tbody>
            </table>
        </div>
        {/if}
        {:else if panel==='Exclusions'}
        <p>Excluded publications stay out of this sample, redraws, suggestions and manual additions until restored or the page reloads. Unpin pinned publications before excluding them.</p>
        <div class="controls">
            {#each excluded as row (row)}
                <button onclick={()=>restore(row)}>Restore {publicationName(row)}</button>
            {:else}
                <span>No exclusions</span>
            {/each}
        </div>
        <input type="search" placeholder="Search all publications" aria-label="Search publications to exclude" bind:value={exclusionSearch}/>
        <div class="exclusions">
            {#each exclusionMatches as row (row)}
                <div>
                    <span>{publicationName(row)} <small>{row.host || ''}</small></span>
                    {#if pins.includes(row)}
                        <button onclick={()=>pin(row)}>Unpin</button>
                    {:else if selected.includes(row)}
                        <button onclick={()=>matrix.replace(row,true)}>Exclude and replace</button>
                    {:else}
                        <button onclick={()=>exclude(row)}>Exclude</button>
                    {/if}
                </div>
            {:else}
                <p>No matches. Search by publication or domain.</p>
            {/each}
        </div>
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
    {#if access}<Access {direct} {selected} {checks} {exportText}/>{/if}
    <Pivot {access} {key} {blockedReason} rows={allowed} {exclude} {remove} {choose} {searchPlatform} bind:source={pivotSource} bind:chosen bind:extended {showSupply} {selected} {checks} {direct} {exportText} {pins} {pin} {swap} {pool} bind:this={matrix}/>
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
    .exclusions{max-height:290px;overflow:auto;max-width:620px;margin-top:8px}
    .exclusions div{display:flex;align-items:center;justify-content:space-between;gap:8px;border-top:1px solid #ddd;padding:4px 0}
    .exclusions button{flex-shrink:0;font-size:12px}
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
    .scroll{overflow:auto;margin-top:12px;background:white}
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

</style>

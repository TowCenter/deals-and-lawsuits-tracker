<script>
    import {accessBots,accessGroups,accessState,accessCsv,parent} from './access.js';
    import {publicationName,original} from './balance.js';
    import {policy} from './sample.js';
    let {selected,checks,exportText,direct}=$props();
    const cells=$derived(selected.map(row=>accessBots.map(bot=>accessState(checks[row.host],bot))));
    const states=['Open','Blocked','Partial','Unnamed','Unknown'];
    const counts=$derived(Object.fromEntries(states.map(state=>[state,accessBots.map((_,i)=>cells.filter(row=>row[i]===state).length)])));
    const leading=$derived(counts.Open.filter((n,i)=>n>counts.Blocked[i]).length);
    const mark={Blocked:'B',Open:'O',Partial:'P',Unnamed:'·',Unknown:'?'};
</script>
<details open>
    <summary>Crawler access · {selected.length} publications · {selected.filter(row=>original.includes(row.name)).length} from original sample · {accessBots.length} crawlers and controls</summary>
    <div class="legend">
        {#each states as state}<span><b data-state={state}>{mark[state]}</b> {state} {counts[state].reduce((a,b)=>a+b,0)}</span>{/each}
        <span aria-live="polite">More open than blocked for {leading} of {accessBots.length}</span>
        <button onclick={()=>exportText(accessCsv(selected,checks,direct),'crawler-access')}>Export crawler data ↓</button>
    </div>
    <p>Only named rules count below. Unnamed means the crawler has no specific rule. Open means no restriction in the named robots.txt group. Actual access and licensing are separate. Hover for details or follow a publication link to its robots.txt.</p>
    <div class="scroll">
    <table aria-label="Named crawler rules by publication">
        <thead><tr><th rowspan="2">Publication</th>
            {#each accessGroups as [platform,company,bots]}
                <th colspan={bots.length} title={company}>{platform}</th>
            {/each}
        </tr><tr>
            {#each accessBots as bot}<th class="bot"><span>{bot}</span></th>{/each}
        </tr></thead>
        <tbody>
        {#each selected as row,i}
            <tr><th scope="row" title={parent(row)||'Parent unrecorded'}>
                {#if row.host}<a href={'https://'+row.host+'/robots.txt'} target="_blank" rel="noreferrer">{publicationName(row)}</a>{:else}{publicationName(row)}{/if}
            </th>
            {#each accessBots as bot,j}
                {@const state=cells[i][j]}
                {@const info=[publicationName(row),bot,state,...(state==='Unnamed'?policy(checks[row.host],bot):[])].join(' · ')}
                <td title={info} aria-label={info} data-state={state}>{mark[state]}</td>
            {/each}</tr>
        {/each}
        </tbody>
        <tfoot>{#each states.slice(0,2) as state}
            <tr><th>{state}</th>{#each accessBots as bot,j}<td class:lead={state==='Open' && counts.Open[j]>counts.Blocked[j]} title={bot+' · '+state}>{counts[state][j]}</td>{/each}</tr>
        {/each}</tfoot>
    </table>
    </div>
</details>
<style>
    details{margin:10px 0 18px;color:#254c6f}
    summary,button{cursor:pointer;font-weight:600}
    .legend{display:flex;align-items:center;gap:12px;flex-wrap:wrap;margin:6px 0;font-size:13px}
    b{display:inline-block;min-width:20px;text-align:center}
    button{margin-left:auto;border:0;background:white;color:inherit;text-decoration:underline}
    p{font-size:12px;margin:5px 0;color:#555}
    .scroll{overflow:auto;max-height:75vh}
    table{border-spacing:0;width:100%;font-size:12px;text-align:center;white-space:nowrap}
    th,td{border:solid white;border-width:0 1px 1px 0;background:#f5f7f8;padding:2px 4px;min-width:24px}
    thead,tfoot{position:sticky;z-index:2}
    thead{top:0}tfoot{bottom:0;font-weight:600}
    thead th{background:#eaf0f4}
    .bot span{writing-mode:vertical-rl;transform:rotate(180deg);font-size:11px;font-weight:500}
    .bot{vertical-align:bottom}
    th:not(.bot):first-child{position:sticky;left:0;text-align:left;z-index:1}
    a{color:inherit;text-decoration:none}
    a:hover{text-decoration:underline}
    [data-state=Blocked]{background:#f9dfdb;color:#862e25}
    .lead,[data-state=Open]{background:#daf2e8;color:#10604e}
    [data-state=Partial]{background:#fff0c8;color:#75500c}
    [data-state=Unnamed]{color:#62717a}
</style>

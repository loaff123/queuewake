import {validate} from './core.mjs'
import {samples} from './samples.mjs'
import {files} from './io.mjs'

const $=id=>document.getElementById(id)
let zh=false, key='surge', x=samples.surge, r, selected, scenario=0, period, worker, revision=0
const tr=(a,b)=>zh?b:a
const num=n=>n.toFixed(2)
const txt=(id,a,b)=>$(id).textContent=tr(a,b)
const span=i=>'+'+i*x.minutes+' – +'+(i+x.block)*x.minutes
const labels={
  base:['Base agents','常驻坐席'],extra:['Relief agents','增援坐席'],block:['Periods of relief','增援时段数'],
  capacity:['Places incl. service','总容量（含通话）'],initial:['Calls at opening','初始系统人数'],
  minutes:['Minutes per period','每段分钟数'],handle:['Mean service (min)','平均服务分钟'],patience:['Mean patience (min)','平均耐心分钟']
}
const names={surge:['Two possible surges','双高峰情景'],bank:['Bank · 07:00–07:50','银行 · 07:00–07:50'],
  reversal:['Forecast miss · reversal','预测失准 · 反例'],quiet:['No calls · tie','无来电 · 并列'],custom:['Your forecast','自定义预测']}
function chrome(){
  document.documentElement.lang=zh?'zh-Hans':'en'
  txt('language','简体中文','English')
  txt('title','When should relief start?','何时增援最合适？')
  txt('tag','Contact centre planning','客服中心排班')
  txt('edit','Edit inputs','编辑参数')
  txt('apply','Recalculate','重新计算')
  txt('cancel','Cancel','取消')
  txt('upload','Load input JSON','载入输入 JSON')
  txt('holdLabel','Optional test curve · excluded from selection','可选检验曲线 · 不参与选时')
  txt('forecastLabel','Expected calls per period · one forecast per line','每段预计来电量 · 每行一个情景')
  txt('hint','Use 1–3 lines of 2–24 comma-separated values (0–250). Use equal lengths. Total places ≤160, extra agents 1–6. Times are whole minutes, 1–60. Large combinations may exceed the work limit.',
    '输入 1–3 行，每行 2–24 个数值（0–250），用逗号分隔，行长一致。总容量最多 160，增援 1–6 人，时间为 1–60 整数分钟。大规模组合可能超过计算上限。')
  txt('foot','Local calculation · No call records required · QueueWake','本地计算 · 无需通话记录 · QueueWake')
  $('sample').ariaLabel=tr('Example','示例')
  $('sample').innerHTML=Object.entries(names).filter(([k])=>k!=='custom'||key==='custom').map(
    ([k,v])=>`<option value="${k}">${tr(...v)}</option>`).join('')
  $('sample').value=key
  $('scenario').ariaLabel=tr('View forecast','查看情景')
  for(const [k,label] of Object.entries(labels)) if($(k)) $(k).previousElementSibling.textContent=tr(...label)
}
const forecastList=()=>x.holdout?[...x.forecasts,x.holdout]:x.forecasts
const outcome=()=>scenario===x.forecasts.length?r.rows[selected].holdout:r.rows[selected].cases[scenario]
function plot(){
  const counts=forecastList()[scenario], n=counts.length, data=outcome().timeline
  const qMax=r.rows.map(row=>Math.max(...(row.cases[scenario]??row.holdout).timeline.map(a=>a.endWaiting)))
  const scale=2*Math.ceil(Math.max(1,...counts,...qMax)/2)
  $('graph').style.minWidth=(n*24)+'px'
  const step=Math.ceil(n/($('graph').clientWidth<480?6:12))
  const pts=[]
  $('graph').innerHTML=counts.map((v,t)=>{
    const active=t>=selected&&t<selected+x.block
    const label=`+${(t+1)*x.minutes} · ${v} ${tr('calls','来电')} · ${num(data[t].endWaiting)} ${tr('waiting','排队')}`
    pts.push([(t+.5)*1000/n,96-92*data[t].endWaiting/scale])
    return `<button class="${active?'active':''}" aria-label="${label}" aria-pressed="${t===period}">
      <i style="height:${92*v/scale}%"></i><span>${(n-1-t)%step?'':'+'+(t+1)*x.minutes}</span></button>`
  }).join('')+`<svg aria-hidden="true" viewBox="0 0 1000 100" preserveAspectRatio="none">
  <polyline points="${pts.join(' ')}" fill="none" stroke="#b44724" stroke-width="3" vector-effect="non-scaling-stroke"/>
  ${pts.map(([a,b])=>`<ellipse cx="${a}" cy="${b}" rx="7" ry="2.4" fill="#b44724"/>`).join('')}</svg>`
  const axis=document.createElement('div')
  axis.className='axis'
  axis.innerHTML=[scale,scale/2,0].map(v=>'<small>'+v+'</small>').join('')
  $('graph').append(axis)
  $('graph').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{period=i;point()})
  const view=$('scroll'), target=$('graph').children[period]
  if(view.scrollWidth>view.clientWidth){
    view.scrollLeft=target.offsetLeft-view.clientWidth/2+target.offsetWidth/2
    txt("instruction","Swipe to see all periods. Select a bar for expected counts. Times mark period ends in minutes.","横滑查看全部时段，选择柱形查看期望值。横轴为各段结束时刻（分钟）。")
  } else {
    txt("instruction","Select a bar for expected counts. Times mark period ends in minutes from opening.","选择柱形查看期望值。横轴标注各段结束时刻，单位为距开场的分钟数。")
  }
  point()
}
function point(){
  const a=outcome().timeline[period]
  const calls=forecastList()[scenario][period], end=(period+1)*x.minutes
  $('graph').querySelectorAll('button').forEach((b,i)=>b.ariaPressed=String(i===period))
  txt('point',`+${end} min  ·  ${calls} calls  ·  ${num(a.endWaiting)} waiting  ·  ${num(100*a.full)}% chance of being full at period end`,
    `+${end} 分钟 · 来电 ${calls} · 段末排队 ${num(a.endWaiting)} · 段末满员概率 ${num(100*a.full)}%`)
}
function detail(){
  const a=outcome()
  $('challenge').hidden=!x.holdout
  if(x.holdout) {
    const format=i=>num(r.rows[i].holdout.missed)
    const gap=r.rows[r.best].holdout.missed-r.rows[r.peak].holdout.missed
    const verdict=Math.abs(gap)<1e-7?tr('Tie','持平'):gap>0?tr('Peak wins','峰值法更好'):tr('Recommendation wins','推荐更好')
    $('challenge').innerHTML='<b>'+tr('Separate test curve','独立检验曲线')+' · '+verdict+'</b><p>'+
      tr('Excluded from planning. Expected misses at recommended / peak / inspected starts',
      '不参与选时。推荐 / 峰值法 / 当前查看方案的预计未接通量')+'　'+
      [r.best,r.peak,selected].map(format).join(' / ')+'</p>'
  }
  $('rows').querySelectorAll('button').forEach((b,i)=>b.ariaPressed=String(i===selected))
  const name=scenario===x.forecasts.length?tr('Test','检验'):String.fromCharCode(65+scenario)
  txt('ledger',name+' · '+span(selected)+' min',name+' · '+span(selected)+' 分钟')
  txt('return','Best start','回到推荐')
  $('stats').innerHTML=[['Missed','未接通',a.missed],['Blocked','满员拒接',a.blocked],['Gave up','放弃',a.abandoned],
    ['Still waiting','截止仍排队',a.endWaiting]].map(([en,cn,v])=>`<div><small>${tr(en,cn)}</small><b>${num(v)}</b></div>`).join('')
  const cost=num(a.overhang), waiting=num(a.waitMinutes)
  $('explain').innerHTML=tr(`${waiting} caller-minutes waiting · ${cost} excess busy agent-minutes after relief`,
    `排队共 ${waiting} 人分钟 · 增援结束后超编忙碌 ${cost} 人分钟`)+
    '<p>'+tr('Expected misses by forecast · inspected / peak rule / achievable minimum','各情景预计未接通量 · 当前 / 峰值法 / 可达最低值')+'</p>'+
    r.rows[selected].cases.map((c,i)=>`<p>${String.fromCharCode(65+i)}　${[c.missed,r.rows[r.peak].cases[i].missed,r.minima[i]].map(num).join('　/　')}</p>`).join('')
  plot()
}
function render(){
  const win=r.rows[r.best], top=Math.max(...r.rows.map(a=>a.regret),1e-10)
  const source=key==='bank'?tr('Historical handled counts as a demand proxy · assumed staffing and times','历史处理量代替需求 · 人数和时长为假设'):
    key==='custom'?tr('Custom input','自定义输入'):tr('Illustrative forecast','示例预测')
  $('origin').textContent=source+'  ·  '+tr(`${x.base} base agents  ·  ${x.minutes} min periods  ·  ${x.forecasts.length} forecasts`,
    `常驻 ${x.base} 人 · 每段 ${x.minutes} 分钟 · ${x.forecasts.length} 个情景`)
  $('summary').innerHTML=[
    [tr('Recommended window (min)','推荐时窗（分钟）'),span(r.best),tr(`${x.extra} extra agents for ${x.block*x.minutes} minutes`,`增援 ${x.extra} 人，持续 ${x.block*x.minutes} 分钟`)],
    [tr('Worst regret · calls','最坏后悔值 · 通'),num(win.regret),tr('Above the best for each forecast','相对各情景最优的最大损失')],
    [tr('Peak rule regret · calls','峰值法后悔值 · 通'),num(r.rows[r.peak].regret),tr('Busiest window starts at +','最忙时窗开始于 +')+r.peak*x.minutes]
  ].map(([a,b,c])=>`<div><small>${a}</small><b>${b}</b><span>${c}</span></div>`).join('')
  txt('shape','Demand & backlog','来电与积压')
  $('scenario').innerHTML=forecastList().map((_,i)=>`<option value="${i}">${i===x.forecasts.length?tr('Test curve','检验曲线'):tr('Forecast ','情景 ')+String.fromCharCode(65+i)}</option>`).join('')
  $('scenario').value=scenario
  $('legend').innerHTML=tr(['Calls in period','Waiting at end','Relief'],['段内来电','段末排队','增援时段']).map(v=>'<span>'+v+'</span>').join('')
  txt('subtitle','Regret by start','按起点比较后悔值')
  txt('relative','Select a start to inspect it. Shorter bars mean fewer extra misses in the worst forecast relative to its own best start.',
    '选起点查看结果。条形越短，相对各情景最优起点多出的未接通量最大值越小。')
  $('rows').innerHTML=r.rows.map(({start:i,regret:v})=>{
    const flags=[i===r.best&&tr('Recommended','推荐'),i===r.peak&&tr('Peak','峰值'),i===r.steady&&tr('Stationary','稳态')].filter(Boolean)
    return `<button class="${i===r.best?'win':''}"><span>+${i*x.minutes}</span><i><em style="width:${v/top*100}%"></em></i><b>${num(v)}</b>${flags.length?'<small>'+flags.join(' · ')+'</small>':''}</button>`
  }).join('')
  $('rows').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>{selected=period=i;detail()})
  txt('model','What the numbers mean','指标说明')
  $('notes').innerHTML=tr([
    'A miss is a blocked call, an abandonment or someone still waiting at cutoff. People already in service count as reached. Include a quiet tail if the queue can drain.',
    'The choice minimises the largest gap to each forecast’s own best block. Ties within 0.00000001 go to the earliest. Peak uses the largest combined volume. Stationary ignores carryover and final backlog when choosing. All are scored with carryover.',
    'Arrivals are Poisson within periods. Service and patience are exponential. Capacity includes calls in service. Calls finish after relief ends. Each completion retires one excess place until the base level returns. Excess time is reported separately from scheduled time. It cannot predict individual overtime.',
    'The bank example uses the first ten five-minute counts in fpp3 bank_calls, 3 March 2003. The assumed opening load matters. Changing 95 to 91 moves this start from +0 to +35. All other inputs are illustrative. This is a planning model with no live feeds.'
  ],[
    '未接通量包括满员拒接、等待中放弃和截止时仍排队的人。已开始通话算接通。如果允许继续消化积压，请在末尾加入低流量时段。',
    '推荐方案最小化相对各情景最优方案的最大损失。差距在 0.00000001 以内取最早。峰值法找各情景合计来电最多的时窗。稳态法选时忽略跨段积压和期末排队，最终一律用动态模型复算。',
    '每段来电服从泊松过程，服务与耐心时间服从指数分布。容量包括通话中人数。增援结束后通话继续，每完成一通就撤一个超编席位，直至回到常驻人数。超编忙碌时间单列，无法推算个人加班。',
    '银行示例使用 fpp3 bank_calls 在 2003 年 3 月 3 日的前十段五分钟统计量。初始人数从 95 改到 91，会把推荐起点从 +0 改至 +35。其余参数为示例假设。模型不接入实时数据。'
  ]).map(v=>'<p>'+v+'</p>').join('')
  $('downloads').replaceChildren()
  for(const [name,body] of Object.entries(files(x,r))) {
    const btn=document.createElement('button')
    btn.textContent='↓ '+name
    btn.onclick=()=>{
      const a=document.createElement('a')
      a.href=URL.createObjectURL(new Blob([body],{type:name.endsWith('json')?'application/json':'text/csv'}))
      a.download=name
      a.click()
      setTimeout(()=>URL.revokeObjectURL(a.href),5000)
    }
    $('downloads').append(btn)
  }
  detail()
}

function edit(open){
  revision++
  $('editor').hidden=!open
  $('sample').disabled=$('edit').disabled=open
  $('workspace').hidden=open
  $('invalid').textContent=''
  if(!open) return
  $('params').innerHTML=Object.entries(labels).map(([k,v])=>
    '<label><span>'+tr(...v)+'</span><input required id="'+k+'" type="number" value="'+x[k]+'"></label>').join('')
  $('hold').value=x.holdout?.join(', ')||''
  $('inputs').value=x.forecasts.map(row=>row.join(', ')).join('\n')
  $('file').value=''
  $('base').focus()
}
function run(input,name){
  validate(input)
  let w
  edit(false)
  $('workspace').hidden=true
  $('edit').disabled=true
  txt('status','Calculating…','计算中…')
  function fail(message){
    if (w && w!==worker) return
    w?.terminate()
    worker=null
    chrome()
    if(r){$('workspace').hidden=false;render()}
    $('status').textContent=message
    $('status').scrollIntoView({block:'nearest'})
    $('sample').disabled=$('edit').disabled=false
  }
  $('sample').disabled=true
  try {
    w=worker??=new Worker('./worker.mjs',{type:'module'})
    w.postMessage(input)
  } catch {
    return fail(tr('Could not start worker. Retry the example.','无法启动计算，请重试。'))
  }
  w.onerror=()=>fail(tr('Calculation failed. Check the static server.','计算失败，请检查静态服务器。'))
  w.onmessage=({data})=>{
    if(w!==worker) return
    if(data.error) return fail(data.error)
    x=input
    key=name
    r=data.result
    selected=r.best
    scenario=0
    period=selected
    $('workspace').hidden=false
    $('status').textContent=''
    $('sample').disabled=$('edit').disabled=false
    chrome()
    render()
  }
}
$('language').onclick=()=>{
  zh=!zh
  chrome()
  if(r&&!$('workspace').hidden) render()
}
$('scenario').onchange=e=>{scenario=Number(e.target.value);detail()}
$('sample').onchange=e=>{if(e.target.value!=='custom')run(samples[e.target.value],e.target.value)}
$('return').onclick=()=>{selected=period=r.best;detail()}
$('edit').onclick=()=>edit(true)
$('cancel').onclick=()=>{edit(false);$('workspace').hidden=!r;if(r) render()}
$('config').onsubmit=e=>{
  e.preventDefault()
  revision++
  try {
    const input=Object.fromEntries(Object.keys(labels).map(k=>[k,Number($(k).value)]))
    const parse=line=>line.split(/[,，]/).map(v=>
      /^\s*(?:\d+\.?\d*|\.\d+)(?:e[-+]?\d+)?\s*$/i.test(v)?Number(v):NaN)
    input.forecasts=$('inputs').value.trim().split(/\r?\n/).map(parse)
    if($('hold').value.trim()) input.holdout=parse($('hold').value)
    run(input,'custom')
  } catch(e){$('invalid').textContent=e.message}
}
$('file').onchange=async e=>{
  const file=e.target.files[0],id=++revision
  if(!file) return
  e.target.value=''
  try {
    if(file.size>16384) throw Error('16 KiB')
    const input=JSON.parse(await file.text())
    if(id===revision) run(input,'custom')
  } catch {if(id===revision) txt('invalid','Invalid input JSON or size above 16 KiB','输入 JSON 无效或超过 16 KiB')}
}
window.addEventListener('resize',()=>{if(r&&!$('workspace').hidden)plot()})
chrome()
run(x,key)

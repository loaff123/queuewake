// Finite system, no service interruptions. All times are in minutes.
const fields = 'base extra capacity initial minutes handle patience block forecasts'.split(' ')
export function work(x) {
  const test=!!x&&Object.hasOwn(x,'holdout')
  if (!x || typeof x !== 'object' || Object.keys(x).length !== fields.length+Number(test) ||
      fields.some(k => !Object.hasOwn(x,k))) throw Error('fields · '+fields.join(', '))
  function range(key, lo, hi) {
    if (!Number.isInteger(x[key]) || x[key]<lo || x[key]>hi) throw Error(key+' · '+lo+'…'+hi)
  }
  range('base',1,159)
  range('extra',1,6)
  range('capacity',x.base+x.extra,160)
  range('initial',0,x.capacity)
  for (const k of ['minutes','handle','patience']) range(k,1,60)
  const f=x.forecasts, n=f?.[0]?.length
  if (!Array.isArray(f) || f.length<1 || f.length>3 || !(n>=2 && n<=24))
    throw Error('forecasts · 1…3 × 2…24')
  range('block',1,n)
  let cost=0
  for (const row of test?[...f,x.holdout]:f) {
    if (!Array.isArray(row) || row.length!==n) throw Error('forecasts · equal lengths / 等长')
    for (const v of row) {
      if (!Number.isFinite(v) || v<0 || v>250) throw Error('forecasts · 0…250')
      cost+=Math.ceil((v+x.capacity*x.minutes/Math.min(x.handle,x.patience))/20)
    }
  }
  return cost*(n-x.block+1)*(1+x.extra)*(1+x.capacity)
}
export function validate(x){
  if (work(x)>4500000)
    throw Error('Work limit · reduce capacity or periods / 请减少容量或时段')
  return x
}

// Layer zero is work-conserving. Layer j>0 has base+j busy after a downshift.
function chain(c, layers, x) {
  const {capacity:K,handle,patience}=x
  const width=K+1, size=width*(layers+1)
  const busy=new Float64Array(size), wait=new Float64Array(size)
  const done=new Int32Array(size), down=new Int32Array(size), up=new Int32Array(size)
  let exit=0
  for (let j=0;j<=layers;j++) for (let n=j?c+j:0;n<=K;n++) {
    const i=j*width+n
    busy[i]=Math.min(n,c+j)/handle
    wait[i]=(n-Math.min(n,c+j))/patience
    exit=Math.max(exit,busy[i]+wait[i])
    done[i]=i-Number(n>0)-(j?width:0)
    down[i]=i-Number(n>0)
    up[i]=i+Number(n<K)
  }
  return {busy,wait,done,down,up,exit,width,size}
}

function interval(p, g, rate, x) {
  const {busy,wait,done,down,up,exit,width,size}=g
  const q=rate+exit, pieces=Math.ceil(q*x.minutes/20), mean=q*x.minutes/pieces
  // Poisson series and integrated weights P(N>k)/q, avoiding 1-CDF cancellation.
  const probs=[1]
  for (let k=1;k<=mean || probs.at(-1)>1e-18;k++) probs.push(probs.at(-1)*mean/k)
  const z=probs.reduce((s,v)=>s+v,0)
  for(let k=0;k<probs.length;k++) probs[k]/=z
  const area=new Float64Array(probs.length)
  for (let k=area.length-2;k>=0;k--) area[k]=area[k+1]+probs[k+1]/q
  const time=new Float64Array(size)
  let out=new Float64Array(size), next=new Float64Array(size)
  for (let part=0;part<pieces;part++) {
    out.fill(0)
    for (let k=0;k<probs.length;k++) {
      next.fill(0)
      for (let i=0;i<size;i++) {
        const a=p[i]
        if (!a) continue
        out[i]+=a*probs[k]
        time[i]+=a*area[k]
        const w=a/q
        next[up[i]]+=w*rate
        next[done[i]]+=w*busy[i]
        next[down[i]]+=w*wait[i]
        next[i]+=w*Math.max(0,exit-busy[i]-wait[i])
      }
      const tmp=p
      p=next
      next=tmp
    }
    const tmp=p
    p=out
    out=tmp
  }
  let mass=0,blocked=0,abandoned=0,completed=0,endWaiting=0,people=0,full=0
  for (let i=0;i<size;i++) {
    mass+=p[i]
    if (i%width===width-1) {
      blocked+=time[i]*rate
      full+=p[i]
    }
    abandoned+=time[i]*wait[i]
    completed+=time[i]*busy[i]
    endWaiting+=p[i]*wait[i]*x.patience
    people+=p[i]*(i%width)
  }
  if (Math.abs(mass-1)>1e-9) throw Error('probability balance')
  return {p,stats:{blocked,abandoned,completed,endWaiting,people,full,waitMinutes:abandoned*x.patience}}
}

function drop(p,x,g) {
  const out=new Float64Array(g.size)
  let overhang=0
  for (let n=0;n<p.length;n++) {
    const extraBusy=Math.max(0,Math.min(n-x.base,x.extra))
    out[extraBusy*g.width+n]=p[n]
    // Successive busy counts form a pure death process until base is reached.
    for (let j=1;j<=extraBusy;j++) overhang+=p[n]*j*x.handle/(x.base+j)
  }
  return {p:out,overhang}
}

function simulate(x,counts,start,graphs) {
  const timeline=[]
  let p=new Float64Array(x.capacity+1),overhang=0,people=x.initial
  p[x.initial]=1
  for (let t=0;t<counts.length;t++) {
    if (t===start+x.block) ({p,overhang}=drop(p,x,graphs.tail))
    const g=t<start?graphs.base:t<start+x.block?graphs.boost:graphs.tail
    const r=interval(p,g,counts[t]/x.minutes,x)
    p=r.p
    const a=r.stats
    if (Math.abs(people+counts[t]-a.blocked-a.abandoned-a.completed-a.people)>1e-7)
      throw Error('call balance')
    people=a.people
    timeline.push(a)
  }
  if (start+x.block===counts.length) overhang=drop(p,x,graphs.tail).overhang
  const sum=k=>timeline.reduce((s,a)=>s+a[k],0)
  const blocked=sum('blocked'), abandoned=sum('abandoned'), endWaiting=timeline.at(-1).endWaiting
  return {missed:blocked+abandoned+endWaiting,blocked,abandoned,endWaiting,
    waitMinutes:sum('waitMinutes'),overhang,timeline}
}

// Detailed balance for one stationary period. All capacity states, including blocking.
function stationary(x,v,c) {
  let w=1,z=1,loss=0
  for (let n=1;n<=x.capacity;n++) {
    const abandon=Math.max(0,n-c)/x.patience
    w*=v/x.minutes/(Math.min(c,n)/x.handle+abandon)
    z+=w
    loss+=w*(x.minutes*abandon+(n===x.capacity?v:0))
    if (z>1e80) { loss/=z; w/=z; z=1 }
  }
  return loss/z
}
function rank(matrix) {
  const minima=matrix[0].map((_,j)=>Math.min(...matrix.map(row=>row[j])))
  const regrets=matrix.map(row=>Math.max(...row.map((v,j)=>v-minima[j])))
  const best=regrets.findIndex(v=>v<=Math.min(...regrets)+1e-8)
  return {minima,regrets,best}
}

export function solve(input) {
  const x=validate(input),{base,extra,block,forecasts:f}=x
  const graphs={base:chain(base,0,x),boost:chain(base+extra,0,x),tail:chain(base,extra,x)}
  const rows=Array.from({length:f[0].length-block+1},(_,start)=>({
    start,cases:f.map(row=>simulate(x,row,start,graphs))
  }))
  const {minima,regrets,best}=rank(rows.map(r=>r.cases.map(a=>a.missed)))
  const loads=rows.map(r=>f.reduce((s,row)=>s+row.slice(r.start,r.start+block).reduce((a,b)=>a+b,0),0))
  const peak=loads.findIndex(v=>v>=Math.max(...loads)-1e-8)
  const steady=rank(rows.map(({start})=>f.map(row=>row.reduce((s,v,t)=>
    s+stationary(x,v,base+(t>=start&&t<start+block?extra:0)),0)))).best
  rows.forEach((row,i)=>{row.regret=regrets[i]})
  const result={best,peak,steady,minima,rows}
  // Freeze every policy before evaluating a separately supplied curve.
  if (x.holdout) {
    for (const row of rows) row.holdout=simulate(x,x.holdout,row.start,graphs)
    result.holdoutMinimum=Math.min(...rows.map(a=>a.holdout.missed))
  }
  return result
}

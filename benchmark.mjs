import {strict as assert} from 'node:assert'
import {cpus} from 'node:os'
import {samples} from './samples.mjs'
import {solve} from './core.mjs'

const seed=43704
let state=seed
function rand(n){
  state=(Math.imul(1664525,state)+1013904223)>>>0
  return Math.floor(state/4294967296*n)
}
const summary=arr=>arr.reduce((a,b)=>a+b,0)/arr.length
function trial(input,unseen){
  const r=solve(input)
  const hold=unseen?solve({...input,forecasts:[unseen]}):null
  const policies={}
  for(const k of ['best','peak','steady']){
    const start=r[k], a=r.rows[start]
    assert(a.regret+1e-8>=r.rows[r.best].regret)
    policies[k]={start,regret:a.regret,missed:a.cases.map(c=>c.missed),overhang:a.cases.map(c=>c.overhang),
      holdMissed:hold?.rows[start].cases[0].missed}
  }
  return {input,unseen,policies}
}
function scores(){
  const trials=Array.from({length:100},()=>{
    const base=2+rand(7),extra=1+rand(3),capacity=base+extra+1+rand(9)
    const peak=2+rand(6), height=4+rand(10)
    function shape(p){
      return Array.from({length:12},(_,i)=>rand(base+1)+Math.max(0,height-4*Math.abs(i-p)))
    }
    const input={base,extra,capacity,initial:rand(capacity+1),minutes:5,handle:2+rand(9),patience:2+rand(9),
      block:1+rand(5),forecasts:[shape(peak),shape(peak+2)]}
    return trial(input,shape(peak+rand(6)-2))
  })
  const stats={}
  for(const k of ['best','peak','steady']){
    const series=trials.map(t=>t.policies[k])
    const difference=series.map((a,i)=>a.holdMissed-trials[i].policies.best.holdMissed)
    stats[k]={meanRegret:summary(series.map(a=>a.regret)),meanHoldMissed:summary(series.map(a=>a.holdMissed)),
      meanExcessMinutes:summary(series.map(a=>summary(a.overhang))),
      transientImproves:series.filter((a,i)=>a.regret>trials[i].policies.best.regret+1e-7).length,
      transientImprovesHold:difference.filter(d=>d>1e-7).length,transientWorseHold:difference.filter(d=>d< -1e-7).length,
      worstHoldExampleIndex:difference.indexOf(Math.min(...difference))}
  }
  return {seed,stats,bank:trial(samples.bank),trials}
}
const stress={base:14,extra:3,capacity:30,initial:14,minutes:10,handle:7,patience:6,block:4,
  forecasts:Array.from({length:3},(_,i)=>Array.from({length:24},(_,t)=>10+((t+3*i)*17%33)))}
function timings(inputs){
  const results={}
  for(const [name,x] of Object.entries(inputs)){
    const expected=solve(x).best
    const ms=[]
    for(let i=0;i<5;i++){
      const now=performance.now()
      const r=solve(x)
      ms.push(performance.now()-now)
      assert.equal(r.best,expected)
    }
    assert(Math.max(...ms)<4000)
    results[name]={input:x,best:expected,ms,median:ms.slice().sort((a,b)=>a-b)[2]}
  }
  const peakKiB=process.resourceUsage().maxRSS
  assert(peakKiB<250*1024)
  return {node:process.version,cpu:cpus()[0].model,platform:process.platform,peakKiB,results}
}
const flag=process.argv[2]
console.log(JSON.stringify(flag==='--scores'?scores():timings(flag==='--stress'?{stress}:{surge:samples.surge,bank:samples.bank}),null,2))

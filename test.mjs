import test from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {spawnSync} from 'node:child_process'
import {samples} from './samples.mjs'
import {solve,validate} from './core.mjs'
import {files} from './io.mjs'
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-7, [a,b].join(' vs '))
const {surge,quiet,reversal,bank}=samples
test('fixtures match browser inputs',()=>{
  for(const [key,v] of Object.entries(samples))
    assert.deepEqual(JSON.parse(readFileSync('examples/'+key+'.json')),v)
})
test('all choices freeze before holdout evaluation',()=>{
  const {holdout,...x}=reversal
  const a=solve(x), b=solve(reversal)
  for(const k of ['best','peak','steady','minima']) assert.deepEqual(a[k],b[k])
  for(const {start,holdout:h,...rest} of b.rows){
    assert.deepEqual(a.rows[start],{start,...rest})
    near(h.missed,solve({...x,forecasts:[holdout]}).rows[start].cases[0].missed)
  }
  near(b.rows[b.best].holdout.missed,18.56422842)
  near(b.rows[b.peak].holdout.missed,16.38965365)
  assert.match(files(reversal,b)['choices.csv'],/25,holdout,18\.564/)
})
test('independent shift in forecast order has no effect on regret',()=>{
  const a=solve(surge), b=solve({...surge,forecasts:surge.forecasts.slice().reverse()})
  assert.equal(a.best,4)
  assert.equal(a.peak,3)
  assert.equal(a.steady,3)
  assert.equal(a.best,b.best)
  near(a.rows[a.best].regret,.7597333681)
  near(a.rows[a.peak].regret,2.0247639306)
  assert(a.rows[a.best].cases[0].missed>a.rows[a.peak].cases[0].missed)
})
test('tie, one feasible block, and all-zero demand',()=>{
  const r=solve(quiet)
  assert.deepEqual([r.best,r.peak,r.steady],[0,0,0])
  for(const row of r.rows) near(row.cases[0].missed,0)
  assert.equal(solve({...quiet,block:6}).rows.length,1)
})
test('time units scale with all durations',()=>{
  const a=solve(surge), b=solve({...surge,minutes:10,handle:12,patience:10})
  for(const v of a.rows){
    const w=b.rows[v.start]
    near(w.regret,v.regret)
    near(w.cases[0].waitMinutes,2*v.cases[0].waitMinutes)
    near(w.cases[1].overhang,2*v.cases[1].overhang)
  }
})
test('independent closed-form challenge to a preemptive shift-end mutant',async()=>{
  const x={...quiet,base:1,extra:1,capacity:2,initial:2,block:1,handle:10,forecasts:[[0,0]]}
  function gate(fn){
    const a=fn(x).rows[0].cases[0]
    near(a.missed,0)
    near(a.overhang,5*Math.exp(-2))
    near(a.timeline[0].completed,2*(1-Math.exp(-1)))
  }
  gate(solve)
  const src=readFileSync('core.mjs','utf8').replace('out[extraBusy*g.width+n]','out[n]')
  const bad=await import('data:text/javascript;base64,'+Buffer.from(src).toString('base64'))
  assert.throws(()=>gate(bad.solve),assert.AssertionError)
})
test('a final-minute drop counts all residual excess time',()=>{
  const a=solve({...quiet,base:1,extra:1,capacity:2,initial:2,block:2,handle:10,forecasts:[[0,0]]})
  near(a.rows[0].cases[0].overhang,5*Math.exp(-4))
})
test('full capacity blocks arrivals, waiting stays zero with all places staffed',()=>{
  const v=solve({...quiet,base:1,extra:1,capacity:2,block:2,minutes:60,forecasts:[[250,250]]})
  const a=v.rows[0].cases[0]
  near(a.waitMinutes,0)
  // At most two initial admissions plus 2 * 120 / 3 expected completions.
  assert(a.blocked>=500-2-2*120/3)
  near(a.blocked+a.timeline[1].people+a.timeline[0].completed+a.timeline[1].completed,500)
  assert.equal(a.endWaiting,0)
})
test('malformed keys, shapes, limits, nonfinite values and oversize jobs',()=>{
  for(const patch of [{initial:16},{base:0},{block:13},{extra:7},{block:.1},{capacity:6},{patience:0},
    {missing:1},{forecasts:[[1,Infinity]]},{forecasts:[[0,1],[0,1,2]]},{holdout:null},{holdout:[0]},
    {holdout:Array(12).fill(-1)},{minutes:60,capacity:160,handle:1,forecasts:[Array(24).fill(50)]}])
    assert.throws(()=>validate({...surge,...patch}))
  assert.throws(()=>validate(JSON.parse(readFileSync('examples/broken.json'))),/capacity/)
})
test('CLI rejects surplus arguments, unsafe shapes and too much batch input',()=>{
  for(const args of [['demo',''],['solve','examples/broken.json'],['batch'],['export','','']]){
    const r=spawnSync(process.execPath,['cli.mjs',...args],{input:' '.repeat(16384)+'[]'})
    assert.equal(r.status,2)
    assert.equal(r.stdout.length,0)
  }
})
test('bank sensitivity to initial load and cutoff',()=>{
  assert.equal(solve({...bank,initial:91}).best,7)
  assert.equal(solve({...bank,initial:92}).best,0)
  const r=solve({...bank,forecasts:[[...bank.forecasts[0],0]]})
  near(r.rows[r.peak].regret,4.739370936)
})

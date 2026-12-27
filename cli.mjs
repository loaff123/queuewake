import {readSync,readFileSync,writeFileSync,mkdirSync,statSync} from 'node:fs'
import {join} from 'node:path'
import {solve,work} from './core.mjs'
import {samples} from './samples.mjs'
import {files} from './io.mjs'
function main(args) {
  const [cmd,path,dest]=args
  if(cmd==='batch'&&args.length===1) {
    const buffer=Buffer.alloc(16385)
    let size=0, count
    while((count=readSync(0,buffer,size,buffer.length-size,null))>0){
      size+=count
      if(size>16384) throw Error('batch > 16 KiB')
    }
    const inputs=JSON.parse(buffer.toString('utf8',0,size))
    if(!Array.isArray(inputs)||!inputs.length||inputs.length>64||
      inputs.reduce((n,x)=>n+work(x),0)>4500000) throw Error('batch limits')
    return inputs.map(solve)
  }
  if(!(cmd==='solve'&&args.length===2&&path || cmd==='export'&&args.length===3&&path&&dest ||
       cmd==='demo'&&args.length===1))
    throw Error('demo | solve FILE | export FILE NEW_DIR | batch < JSON')
  if(path&&(!statSync(path).isFile()||statSync(path).size>16384)) throw Error('Expected file <= 16 KiB')
  const input=path?JSON.parse(readFileSync(path,'utf8')):samples.surge
  const result=solve(input)
  if(cmd==='solve') return result
  if(cmd==='export') {
    mkdirSync(dest)
    for(const [file,data] of Object.entries(files(input,result))) writeFileSync(join(dest,file),data,{flag:'wx'})
  }
  return {startMinute:result.best*input.minutes,duration:input.block*input.minutes,
    extra:input.extra,choices:['best','peak','steady'].map(k=>{
      const {start,cases,regret}=result.rows[result[k]]
      return {policy:k,startMinute:start*input.minutes,regret,missed:cases.map(a=>a.missed),
        excessBusyMinutes:cases.map(a=>a.overhang),holdoutMissed:result.rows[start].holdout?.missed}
    })}
}
try { console.log(JSON.stringify(main(process.argv.slice(2)),null,2)) }
catch(e) { console.error(e.message); process.exitCode=2 }

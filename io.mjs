export function files(input,result) {
  const lines=['start_min,scenario,missed,blocked,abandoned,waiting_at_cutoff,caller_minutes,overhang_minutes,max_regret']
  const curve=['start_min,scenario,period_end_min,expected_calls,expected_waiting,prob_full,blocked,abandoned,completed']
  for (const r of result.rows) (r.holdout?[...r.cases,r.holdout]:r.cases).forEach((a,i)=>{
    const pair=[r.start*input.minutes,a===r.holdout?'holdout':i+1]
    lines.push([...pair,a.missed,a.blocked,a.abandoned,a.endWaiting,a.waitMinutes,a.overhang,r.regret].join(','))
    a.timeline.forEach((v,t)=>curve.push([...pair,(t+1)*input.minutes,(a===r.holdout?input.holdout:input.forecasts[i])[t],
      v.endWaiting,v.full,v.blocked,v.abandoned,v.completed].join(',')))
  })
  return {'input.json':JSON.stringify(input,null,2)+'\n','choices.csv':lines.join('\n')+'\n',
    'timeline.csv':curve.join('\n')+'\n','result.json':JSON.stringify(result,null,2)+'\n'}
}

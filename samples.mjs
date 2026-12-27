export const samples={
  surge:{base:5,extra:2,capacity:15,initial:3,minutes:5,handle:6,patience:5,block:4,
    forecasts:[[2,3,5,13,11,6,6,5,4,4,2,1],[2,3,3,4,6,12,11,7,6,5,3,1]]},
  bank:{base:90,extra:5,capacity:125,initial:95,minutes:5,handle:5,patience:4,block:3,
    forecasts:[[111,113,76,82,91,87,75,89,99,125]]},
  reversal:{base:4,extra:3,capacity:14,initial:11,minutes:5,handle:7,patience:5,block:4,
    forecasts:[[2,1,2,4,6,11,4,4,0,4,4,1],[4,4,2,4,3,2,8,9,7,2,3,1]],
    holdout:[2,4,4,10,8,3,0,3,0,4,1,2]},
  quiet:{base:4,extra:2,capacity:12,initial:0,minutes:10,handle:3,patience:6,block:2,
    forecasts:[[0,0,0,0,0,0]]}
}

export function parseLrc(raw){
  const result=[]
  const offset=Number(raw.match(/\[offset:([+-]?\d+)\]/i)?.[1]||0)/1000
  for(const line of raw.split(/\r?\n/)){
    const tags=[...line.matchAll(/\[(\d+):([0-5]\d(?:[.]\d{1,3})?)\]/g)]
    if(!tags.length)continue
    const text=line.slice(tags.at(-1).index+tags.at(-1)[0].length).trim()
    if(text)for(const [,min,sec] of tags)result.push({at:Math.max(0,Number(min)*60+Number(sec)+offset),text})
  }
  return result.sort((a,b)=>a.at-b.at)
}
export function lineAt(lines,time){
  let left=0,right=lines.length
  while(left<right){
    const m=(left+right)>>1
    if(lines[m].at<=time)left=m+1
    else right=m
  }
  return left-1
}

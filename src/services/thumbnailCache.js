import {prefix,privateMode} from './profiles.js'
const bucket=prefix+'nx-art-v1'
const pending=new Set()
export async function clearArtwork(){
  if(!privateMode && globalThis.caches)await caches.delete(bucket)
}
// Use the browser HTTP cache first, then keep a bounded per-profile offline copy.
export async function rememberArtwork(url){
  if(privateMode||!globalThis.caches||!url||pending.has(url)||navigator.connection?.saveData)return
  try{
    const origin=new URL(url)
    if(origin.protocol!=='https:'||!['i.ytimg.com','i1.ytimg.com','img.youtube.com'].includes(origin.hostname))return
    pending.add(url)
    const cache=await caches.open(bucket)
    if(await cache.match(url))return
    const res=await fetch(url,{cache:'force-cache',credentials:'omit'})
    if(!res.ok||!res.headers.get('content-type')?.startsWith('image/')||res.headers.get('cache-control')?.includes('no-store'))return
    const blob=await res.blob()
    if(blob.size>300000)return
    await cache.put(url,new Response(blob))
    const keys=await cache.keys()
    for(const key of keys.slice(0,Math.max(0,keys.length-48)))await cache.delete(key)
  }catch{}finally{pending.delete(url)}
}
export async function restoreArtwork(img,url){
  if(privateMode||!globalThis.caches||!url||img.src!==url)return
  try{
    const res=await (await caches.open(bucket)).match(url)
    if(!res)return
    const blob=await res.blob()
    if(!img.isConnected||img.src!==url)return
    const src=URL.createObjectURL(blob)
    img.src=src
    setTimeout(()=>URL.revokeObjectURL(src),15000)
  }catch{}
}

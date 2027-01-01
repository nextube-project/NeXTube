import test from 'node:test'
import assert from 'node:assert/strict'
import { registerHooks } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'

registerHooks({resolve(specifier,ctx,next){
  return next(['./storageService','./secureStorage'].includes(specifier)?specifier+'.js':specifier,ctx)
}})
const disk=new Map()
Object.defineProperty(globalThis,'localStorage',{value:{
  getItem:key=>disk.get(key),setItem:(key,value)=>disk.set(key,value)
},configurable:true})
const downloads=await import('../src/services/offlineDownloadService.js')
const {startVideoDownload,pauseTransfer,getDownloads,running,cancelVideoDownload}=downloads

test('failed direct download never substitutes sample media',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('',{status:404})})
  const videoUrl='https://example.invalid/missing.mp4'
  await startVideoDownload({id:'missing',videoUrl})
  await delay(15)
  assert.deepEqual(calls,[videoUrl])
  assert.equal(getDownloads()[0].status,'error')
})
test('a paused transfer can resume, pause again and cancel',async t=>{
  let reads=0
  t.mock.method(globalThis,'fetch',async()=>({
    ok:true,headers:new Headers({'content-type':'video/mp4'}),
    body:{getReader(){return {async read(){reads++;await delay(10);return {value:new Uint8Array(20),done:false}}}}}
  }))
  const id='test'
  await startVideoDownload({id,videoUrl:'https://example.invalid/test.mp4'})
  pauseTransfer(id,true)
  await delay(20)
  assert.equal(reads,0)
  pauseTransfer(id,false)
  await delay(35)
  assert.ok(reads>0)
  pauseTransfer(id,true)
  globalThis.window={}
  cancelVideoDownload(id)
  await delay(25)
  assert.equal(running(id),false)
  assert.ok(!getDownloads().some(d=>d.id===id))
})

test('rejects truncated files and partial HTTP ranges',async t=>{
  for(const status of [200,206]){
    const headers={'content-type':'video/mp4','content-length':status===200?'100':'3'}
    if(status===206)headers['content-range']='bytes 0-2/10'
    const mock=t.mock.method(globalThis,'fetch',async()=>new Response('abc',{status,headers}))
    await startVideoDownload({id:'partial',videoUrl:'https://example.invalid/test.mp4'})
    await delay(20)
    assert.equal(getDownloads()[0].status,'error')
    assert.match(getDownloads()[0].errorMsg,/Incomplete|Partial/)
    mock.mock.restore()
  }
})
test('unknown size waits for storage commit before showing completion',async t=>{
  const tx={objectStore:()=>({put:()=>({})})}
  globalThis.window={indexedDB:{open(){
    const request={}
    queueMicrotask(()=>request.onsuccess({target:{result:{transaction:()=>tx}}}))
    return request
  }}}
  t.mock.method(globalThis,'fetch',async()=>new Response('abc',{headers:{'content-type':'video/mp4'}}))
  await startVideoDownload({id:'store',videoUrl:'https://example.invalid/test.mp4'})
  await delay(20)
  assert.equal(getDownloads()[0].status,'saving')
  assert.equal(getDownloads()[0].progress,null)
  tx.oncomplete()
  await delay(10)
  assert.equal(getDownloads()[0].progress,100)
  assert.equal(getDownloads()[0].totalBytes,3)
})

test('a 403 advances to a distinct audio source without accepting video',async t=>{
  const calls=[]
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url)
    if(url.endsWith('old'))return new Response('',{status:403})
    return new Response('ok',{headers:{'content-type':url.endsWith('video')?'video/mp4':'audio/mp4'}})
  })
  const urls=['old','old','video','new'].map(s=>'https://example.invalid/'+s)
  const res=await downloads.firstPlayableStream(urls,true,new AbortController().signal)
  assert.equal(res.headers.get('content-type'),'audio/mp4')
  assert.deepEqual(calls,[urls[0],urls[2],urls[3]])
})
test('reports server denial when all sources refuse',async t=>{
  t.mock.method(globalThis,'fetch',async()=>new Response('',{status:403}))
  await assert.rejects(downloads.firstPlayableStream(['https://example.invalid/audio'],true,new AbortController().signal),/403/)
})

test('range continuation requires an identical file and exact offset',async t=>{
 const base={url:'https://example.invalid/file',headers:new Headers({'etag':'"same"','content-type':'audio/mp4'})}
 let tag='"same"'
 t.mock.method(globalThis,'fetch',async(url,{headers})=>{
   assert.equal(headers.Range,'bytes=3-')
   assert.equal(headers['If-Range'],'"same"')
   return new Response('def',{status:206,headers:{etag:tag,'content-type':'audio/mp4','content-range':'bytes 3-5/6'}})
 })
 const signal=new AbortController().signal
 assert.equal(await (await downloads.resumeResponse(base,3,6,signal)).text(),'def')
 tag='"different"'
 assert.equal(await downloads.resumeResponse(base,3,6,signal),null)
})
test('default queue starts only two simultaneous downloads',async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',(url,{signal})=>new Promise((_,reject)=>{
   calls.push(url)
   signal.addEventListener('abort',()=>reject(Error('cancelled')))
 }))
 const ids=['one','two','three']
 try{
   for(const id of ids)await startVideoDownload({id,videoUrl:'https://example.invalid/'+id})
   await delay(15)
   assert.equal(calls.length,2)
   assert.equal(getDownloads()[0].status,'queued')
   cancelVideoDownload('one')
   await delay(20)
   assert.equal(calls.length,3)
 }finally{for(const id of ids)cancelVideoDownload(id)}
})
test('watch history resumes an unfinished track and expires old entries',async()=>{
 const store=await import('../src/services/storageService.js')
 store.addToWatchHistory({id:'music1',music:true})
 store.recordProgress('music1',45,81,true)
 assert.equal(store.resumeAt('music1'),81)
 store.recordProgress('music1',99,178,true)
 assert.equal(store.resumeAt('music1'),0)
 store.updateAppSettings({historyDays:'7'})
 const {secureSetSync}=await import('../src/services/secureStorage.js')
 secureSetSync(store.KEYS.HISTORY,[{id:'old',watchedAt:Date.now()-8*86400000}])
 assert.equal(store.getWatchHistory().length,0)
})

test('expired link is skipped before fetching a fresh one',async t=>{
 const calls=[]
 t.mock.method(globalThis,'fetch',async url=>{calls.push(url);return new Response('ok',{headers:{'content-type':'audio/mp4'}})})
 const fresh='https://example.invalid/new'
 await downloads.firstPlayableStream(['https://example.invalid/old?expire=1',fresh],true,new AbortController().signal)
 assert.deepEqual(calls,[fresh])
})

test('skip a truncated candidate when a complete stream is available',async t=>{
  t.mock.method(globalThis,'fetch',async url=>url.endsWith('part')
    ?new Response('a',{status:206,headers:{'content-type':'audio/mp4','content-range':'bytes 0-0/3'}})
    :new Response('abc',{headers:{'content-type':'audio/mp4'}}))
  const result=await downloads.firstPlayableStream(['https://example.invalid/part','https://example.invalid/full'],true,new AbortController().signal)
  assert.equal(await result.text(),'abc')
})

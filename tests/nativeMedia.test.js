import test from 'node:test'
import assert from 'node:assert/strict'
import {registerHooks} from 'node:module'
import {setTimeout as wait} from 'node:timers/promises'
registerHooks({resolve(specifier,ctx,next){
  return next(['./storageService','./secureStorage'].includes(specifier)?specifier+'.js':specifier,ctx)
}})
const disk=new Map()
Object.defineProperty(globalThis,'localStorage',{value:{getItem:k=>disk.get(k),setItem:(k,v)=>disk.set(k,v)},configurable:true})
const actions=[]
const callbacks={}
globalThis.androidBridge={}
globalThis.Capacitor={
  PluginHeaders:[{name:'NativeMedia',methods:[
    {name:'transfer',rtype:'promise'},{name:'addListener'},{name:'removeListener'}
  ]}],
  nativeCallback(plugin,method,args,cb){if(method==='addListener')callbacks[args.eventName]=cb;return '1'},
  async nativePromise(plugin,method,args){
    actions.push(args.action)
    if(args.action==='start'){
      if(args.url.endsWith('denied'))throw Error('HTTP 403')
      callbacks.bytes({key:args.key,bytes:20,total:100})
      return {bytes:100,engine:'mock'}
    }
  }
}
const service=await import('../src/services/offlineDownloadService.js')
test('Android uses native storage, then plays by profile key and removes the file',async()=>{
  assert.equal(service.hasNativeMedia(),true)
  const video={id:'test-1',videoUrl:'https://example.invalid/movie.mp4'}
  const signal=new AbortController().signal
  const source=await service.nativeSource(video,signal)
  assert.equal(source.url,video.videoUrl)
  await service.startVideoDownload(video)
  await wait(35)
  assert.equal(service.getDownloads()[0].status,'completed')
  assert.equal(service.getDownloads()[0].downloadedBytes,100)
  assert.deepEqual(await service.nativeSource(video,signal),{key:source.key,offline:true})
  globalThis.window={}
  service.cancelVideoDownload(video.id)
  await wait(10)
  assert.deepEqual(actions,['start','remove'])
})
test('Android reports denied media without marking it saved',async()=>{
  await service.startVideoDownload({id:'test-2',videoUrl:'https://example.invalid/denied'})
  await wait(35)
  assert.equal(service.getDownloads()[0].status,'error')
  assert.match(service.getDownloads()[0].errorMsg,/403/)
})

test('direct formats keep combined video separate from audio and skip expired URLs',()=>{
  const video=(height,url)=>({height,url,mimeType:'video/mp4'})
  const data={formats:[video(360,'https://example.invalid/360'),video(720,'https://example.invalid/720'),
    video(720,'https://example.invalid/expired?expire=1'),video(720,undefined)],
    adaptiveFormats:[video(1080,'https://example.invalid/silent'),{mimeType:'audio/mp4',url:'https://example.invalid/audio'}]}
  assert.deepEqual(service.selectDirectFormats(data,false,'720p HD'),['https://example.invalid/720','https://example.invalid/360'])
  assert.deepEqual(service.selectDirectFormats(data,true,'Audio Only'),['https://example.invalid/audio'])
})

test('guest playback prefers less data on a slow connection and honors explicit video quality',()=>{
  const data={adaptiveFormats:[96000,160000,320000].map(bitrate=>({
    bitrate,url:'https://example.invalid/'+bitrate,mimeType:'audio/mp4'
  })),formats:[360,720].map(height=>({height,url:'https://example.invalid/'+height,mimeType:'video/mp4'}))}
  assert.equal(service.selectDirectFormats(data,true,'Auto',true)[0],'https://example.invalid/96000')
  assert.equal(service.selectDirectFormats(data,true,'Auto')[0],'https://example.invalid/160000')
  assert.equal(service.selectDirectFormats(data,false,'Auto',true)[0],'https://example.invalid/360')
  assert.equal(service.selectDirectFormats(data,false,'720p',true)[0],'https://example.invalid/720')
})

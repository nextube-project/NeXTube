import {prefix, privateMode} from './profiles.js'
// NeXTube In-App Offline Media & Download Manager
// High-performance IndexedDB binary storage + Live Chunked Progress Tracking

import { getAppSettings,getDownloads, updateDownloadsList } from './storageService';
export { getDownloads };
import {Capacitor,registerPlugin} from '@capacitor/core'
export const nativeMedia=registerPlugin('NativeMedia')
export const hasNativeMedia=()=>Capacitor.getPlatform()==='android' && Capacitor.isPluginAvailable('NativeMedia')
export const mediaKey=id=>JSON.stringify([prefix,id])

export function selectDirectFormats(data,audio,quality,constrained=false){
  const target=Number(String(quality).match(/\d+/)?.[0])||720
  const formats=audio?data?.adaptiveFormats:data?.formats
  const rank=f=>audio?Math.abs((f.bitrate||128000)-(constrained?96000:160000)):
    Math.abs((f.height||360)-(constrained&&quality==='Auto'?360:target))
  return (formats||[]).filter(f=>f.mimeType?.startsWith(audio?'audio/':'video/')&&validLink(f.url))
    .sort((a,b)=>rank(a)-rank(b)).map(f=>f.url)
}
export async function invalidateSource(video){
  const id=video.youtubeEmbedId||video.id
  if(/^[a-zA-Z0-9_-]{11}$/.test(id)){
    const api=await import('./youtubeApi.js')
    api.invalidatePlayer(id)
  }
}
export async function nativeSource(video,signal,quality,skip,preferAudio=false){
  if(!hasNativeMedia()||video.local)return null
  const key=mediaKey(video.id)
  if(getDownloads().some(d=>d.id===video.id&&d.nativeFile&&d.status==='completed'))return {key,offline:true}
  if(isLegacyDownload(video.id))return null
  const connection=globalThis.navigator?.connection
  const report={preferAudio,constrained:!!connection?.saveData||['slow-2g','2g','3g'].includes(connection?.effectiveType)}
  for await(const url of streamCandidates(video,!!video.isAudioOnly,quality||'Auto',signal,report)){
    if(signal.aborted)return null
    if(validLink(url)&&url!==skip)return {key,url}
  }
  return null
}
function isLegacyDownload(id){
  return getDownloads().some(item=>item.id===id&&item.status==='completed'&&!item.nativeFile)
}
function validLink(url){
  try{
    const parsed=new URL(url)
    const expiry=Number(parsed.searchParams.get('expire'))
    return parsed.protocol==='https:' && !(expiry>0 && expiry*1000<=Date.now())
  }catch{return false}
}

async function nativeTransfer(video,audio,quality,task){
  const key=mediaKey(video.id)
  const seen=new Set()
  const report={}
  let denied=false,last=''
  const patch=fields=>{
    if(task.signal.aborted)return
    updateDownloadsList(getDownloads().map(item=>item.id===video.id?{...item,...fields}:item))
    notifyListeners()
  }
  const sub=await nativeMedia.addListener('bytes',p=>{
    if(p.key!==key||task.paused)return
    patch({downloadedBytes:p.bytes,totalBytes:p.total,fileSize:formatBytes(p.bytes),
      progress:p.total?Math.min(99,Math.floor(100*p.bytes/p.total)):null,speed:null})
  })
  try{
    for await(const url of streamCandidates(video,audio,quality,task.signal,report)){
      if(task.signal.aborted)return
      if(!validLink(url)||seen.has(url))continue
      seen.add(url)
      if(task.paused)await new Promise(resolve=>{task.resume=resolve})
      if(task.signal.aborted)return
      try{
        const result=await nativeMedia.transfer({action:'start',key,url,audio})
        if(task.signal.aborted)return
        patch({status:'completed',nativeFile:true,engine:result.engine,partial:undefined,
          downloadedBytes:result.bytes,totalBytes:result.bytes,fileSize:formatBytes(result.bytes),
          progress:100,speed:null,downloadedAt:Date.now()})
        return
      }catch(e){
        await invalidateSource(video)
        last=e.message||'Interrupted'
        if(last.includes('403'))denied=true
        if(last.includes('storage'))break
      }
    }
    throw Error(denied?'Source refused download (403). No usable link available.':last||report.message||'No compatible download link provided.')
  }finally{await sub.remove()}
}


export const DB_NAME = prefix + 'tubeyoux_offline_db';
const DB_VERSION = 1;
const STORE_NAME = 'offline_videos';

let dbInstance = null;
const activeAbortControllers = new Map();
const progressListeners = new Set();
const waiting=[]
let slots=0
function drain(){
  const limit=Number(getAppSettings().transferLimit)||2
  while(slots<limit && waiting.length){
    const task=waiting.shift()
    if(task.signal.aborted)continue
    slots++
    task.resolve(true)
  }
}
function acquire(signal){
  return new Promise(resolve=>{
    waiting.push({signal,resolve})
    signal.addEventListener('abort',()=>resolve(false),{once:true})
    drain()
  })
}
if(typeof window!=='undefined')window.addEventListener('nx-settings',drain)
let lastNotice=''
function updateNotice(items){
  const active=items.filter(d=>running(d.id))
  const item=active.find(d=>d.status==='downloading')||active[0]
  const text=item ? active.length+(active.length===1?' download · ':' downloads · ')+(item.status==='downloading'?(item.progress==null?item.fileSize:item.progress+'%'):item.status) : ''
  if(text===lastNotice)return
  lastNotice=text
  if(globalThis.window?.Capacitor?.isNativePlatform?.()){
    import('@capacitor/core').then(({registerPlugin})=>{
      if(lastNotice===text)return registerPlugin('DevicePrivacy').transfer({text,percent:item?.progress??-1})
    }).catch(()=>{})
  }
}


/**
 * Initialize IndexedDB for storing offline video Blobs safely up to gigabytes.
 */
export function initOfflineDb() {
  if (privateMode) return null;
  if (dbInstance) return Promise.resolve(dbInstance);

  return new Promise((resolve, _reject) => {
    if (!window.indexedDB) {
      console.warn('IndexedDB not supported in this environment');
      return resolve(null);
    }

    const request = window.indexedDB.open(DB_NAME, DB_VERSION);

    request.onupgradeneeded = (e) => {
      const db = e.target.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'id' });
      }
    };

    request.onsuccess = (e) => {
      dbInstance = e.target.result;
      resolve(dbInstance);
    };

    request.onerror = (e) => {
      console.error('IndexedDB open error:', e);
      resolve(null);
    };
  });
}

/**
 * Store a downloaded video Blob into IndexedDB
 */
export async function saveOfflineMedia(id, blob, mimeType = 'video/mp4', signal) {
  const db = await initOfflineDb();
  if (!db || signal?.aborted) return false;

  return new Promise((resolve, _reject) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const record = {
        id,
        blob,
        mimeType,
        size: blob.size,
        savedAt: Date.now()
      };
      signal?.addEventListener('abort',()=>{try{tx.abort()}catch{}},{once:true})
      const putReq = store.put(record);
      tx.oncomplete = () => resolve(true);
      tx.onabort = () => resolve(false);
      putReq.onerror = (err) => {
        console.error('Error saving blob to IndexedDB:', err);
        resolve(false);
      };
    } catch (err) {
      console.error('saveOfflineMedia exception:', err);
      resolve(false);
    }
  });
}

/**
 * Retrieve a stored video Blob from IndexedDB
 */
export async function getOfflineMedia(id) {
  const db = await initOfflineDb();
  if (!db) return null;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const getReq = store.get(id);
      getReq.onsuccess = () => {
        if (getReq.result && getReq.result.blob) {
          resolve(getReq.result.blob);
        } else {
          resolve(null);
        }
      };
      getReq.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Delete a stored video Blob from IndexedDB
 */
export async function deleteOfflineMedia(id) {
  const db = await initOfflineDb();
  if (!db) return false;

  return new Promise((resolve) => {
    try {
      const tx = db.transaction([STORE_NAME], 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const delReq = store.delete(id);
      delReq.onsuccess = () => resolve(true);
      delReq.onerror = () => resolve(false);
    } catch {
      resolve(false);
    }
  });
}

/**
 * Check if media is stored offline
 */
export async function isMediaCachedOffline(id) {
  const blob = await getOfflineMedia(id);
  return !!blob;
}

/**
 * Listeners for live download updates
 */
export function subscribeDownloads(callback) {
  progressListeners.add(callback);
  return () => progressListeners.delete(callback);
}

function notifyListeners() {
  const currentList = getDownloads();
  updateNotice(currentList)
  for (const listener of progressListeners) {
    try {
      listener(currentList);
    } catch (e) {
      console.error('Error in download listener:', e);
    }
  }
}

function formatBytes(bytes) {
  if (!bytes || bytes <= 0) return '0 MB';
  const mb = bytes / (1024 * 1024);
  return mb >= 1024 ? `${(mb / 1024).toFixed(1)} GB` : `${mb.toFixed(1)} MB`;
}

function formatSpeed(bytesPerSec) {
  if (!bytesPerSec || bytesPerSec <= 0) return '0 KB/s';
  const kb = bytesPerSec / 1024;
  if (kb >= 1024) {
    return `${(kb / 1024).toFixed(1)} MB/s`;
  }
  return `${Math.round(kb)} KB/s`;
}

const QUALITY_SIZE_ESTIMATES = {
  '1080p': 78 * 1024 * 1024,
  '720p': 42 * 1024 * 1024,
  '480p': 23 * 1024 * 1024,
  '360p': 14 * 1024 * 1024,
  'Audio': Math.round(4.8 * 1024 * 1024)
};

let innertubeAndroid = null;
let innertubeIOS = null;

async function getInnertube(client = 'ANDROID') {
  try {
    const { Innertube, ClientType } = await import('youtubei.js/web.bundle');
    if (client === 'IOS') {
      if (!innertubeIOS) {
        innertubeIOS = await Innertube.create({ client_type: ClientType.IOS });
      }
      return innertubeIOS;
    }
    if (!innertubeAndroid) {
      innertubeAndroid = await Innertube.create({ client_type: ClientType.ANDROID });
    }
    return innertubeAndroid;
  } catch (err) {
    console.warn('Innertube creation error:', err);
    return null;
  }
}

// Resolve lazily so a failed or expired URL does not end the entire transfer.
async function* streamCandidates(video,isAudio,quality,signal,report={}) {
  if((!isAudio || video.isAudioOnly===true || /[.](mp3|m4a|aac|ogg|opus|wav)([?#]|$)/i.test(video.videoUrl)) && /^https?:/.test(video.videoUrl) && !video.videoUrl.includes('commondatastorage.googleapis.com'))
    yield video.videoUrl
  const videoId=video.youtubeEmbedId || video.id
  if(!/^[a-zA-Z0-9_-]{11}$/.test(videoId))return
  if(hasNativeMedia()&&!signal.aborted){
    try{
      const api=await import('./youtubeApi.js')
      const response=await bounded(api.playerMetadata(videoId),4500)
      if(signal.aborted)return
      const status=response?.playabilityStatus?.status
      report.message=!response?'Could not fetch media information.':status&&status!=='OK'?
        'Playback status: '+status:'No direct '+(isAudio?'audio':'video with audio')+' link for this item.'
      if(status&&status!=='OK'){
        if(status==='LOGIN_REQUIRED')report.message='YouTube requires sign-in for this request. No offline link provided.'
        return
      }
      const audioFirst=report.preferAudio&&!isAudio
      const links=selectDirectFormats(response?.streamingData,isAudio,quality,report.constrained)
      if(audioFirst)links.unshift(...selectDirectFormats(response?.streamingData,true,quality,report.constrained))
      for(const url of links){
        if(signal.aborted)return
        yield url
      }
    }catch{report.message='Media information request failed or timed out.'}
  }
  const target=quality==='Auto'&&report.constrained?360:Number(quality.match(/\d+/)?.[0])||720
  const rank=f=>Math.abs((parseInt(f.quality_label||f.quality,10)||360)-target)
  for(const client of isAudio?['IOS','ANDROID']:['ANDROID','IOS']){
    if(signal.aborted)return
    try{
      const yt=await bounded(getInnertube(client),6000)
      if(!yt || signal.aborted)continue
      const info=await bounded(yt.getBasicInfo(videoId,{client}),8000)
      const data=info?.streaming_data
      if(report.preferAudio&&!isAudio){
        const audio=selectDirectFormats({adaptiveFormats:data?.adaptive_formats?.map(f=>({
          mimeType:f.mime_type,bitrate:f.bitrate,url:f.url
        }))},true,quality,report.constrained)
        for(const link of audio.slice(0,2))yield link
      }
      const formats=isAudio ? data?.adaptive_formats : data?.formats
      const matches=(formats||[]).filter(f=>f.url && f.mime_type?.startsWith(isAudio?'audio/':'video/'))
      matches.sort(isAudio?(a,b)=>Number(b.mime_type.includes('mp4'))-Number(a.mime_type.includes('mp4')):(a,b)=>rank(a)-rank(b))
      for(const f of matches.slice(0,2))yield f.url
    }catch{ /* Try the next source. */ }
  }
  const pipedEndpoints = [
    `https://api.piped.private.coffee/streams/${videoId}`,
    `https://pipedapi.tokhmi.xyz/streams/${videoId}`,
    `https://pipedapi.kavin.rocks/streams/${videoId}`
  ];

  for (const endpoint of pipedEndpoints) {
    if(signal.aborted)return
    try {
      const res = await fetch(endpoint, { signal: AbortSignal.timeout(3500) });
      if (res.ok) {
        const data = await res.json();
        const matches=isAudio ? data.audioStreams||[] : (data.videoStreams||[]).filter(f=>!f.videoOnly).sort((a,b)=>rank(a)-rank(b))
        const best=matches.find(f=>f.url)
        if(best)yield best.url
      }
    } catch {
      // Continue to next endpoint
    }
  }

  return null;
}

export async function resumeResponse(response,offset,total,signal){
  const tag=response.headers.get('etag')
  if(!response.url || !tag?.startsWith('"') || offset<=0 || offset>=total)return null
  const part=await bounded(fetch(response.url,{signal,headers:{Range:'bytes='+offset+'-','If-Range':tag}}),15000)
  if(part.status===206 && part.headers.get('etag')===tag &&
     part.headers.get('content-range')==='bytes '+offset+'-'+(total-1)+'/'+total &&
     part.headers.get('content-type')===response.headers.get('content-type') &&
     !part.headers.get('content-encoding'))return part
  await part.body?.cancel()
  return null
}

export async function firstPlayableStream(candidates,isAudio,signal){
  const seen=new Set()
  let denied=0,expired=0,partial=0
  for await(const url of candidates){
    if(signal.aborted)throw Error('Cancelled')
    if(!/^https?:/.test(url)||seen.has(url))continue
    seen.add(url)
    let until
    try{until=Number(new URL(url).searchParams.get('expire'))}catch{continue}
    if(until>0&&until*1000<=Date.now()){expired++;continue}
    const controller=new AbortController()
    const stop=()=>controller.abort()
    signal.addEventListener('abort',stop,{once:true})
    try{
      let res
      for(let n=0;n<2;n++){
        if(signal.aborted)throw Error('Cancelled')
        try{res=await bounded(fetch(url,{signal:controller.signal}),10000)}
        catch(err){if(n||signal.aborted||err.message==='Transfer timed out')throw err}
        if(n || res?.ok || (res && res.status<500 && res.status!==408))break
        await res?.body?.cancel()
        await new Promise(r=>setTimeout(r,700))
      }
      const mime=res.headers.get('content-type')||''
      if(res.ok && mime.toLowerCase().startsWith(isAudio?'audio/':'video/')){
        const range=res.headers.get('content-range')
        const full=range?.match(/^bytes 0-(\d+)\/(\d+)$/i)
        if(!range && res.status!==206 || full && +full[1]+1===+full[2])return res
        partial++
      }
      if(res.status===403)denied++
    }catch{ /* A fresh source may still work. */ }
    signal.removeEventListener('abort',stop)
    stop()
  }
  if(partial)throw Error('Partial response. No complete file available.')
  if(denied){
    throw Error((isAudio?'Audio':'Video')+' download refused (403) on '+denied+' of '+(seen.size-expired)+' links. No usable link found.')
  }
  if(expired&&expired===seen.size)throw Error('Download links expired. Refresh the video and retry.')
  throw Error('No downloadable stream available.')
}

function openStream(video,isAudio,quality,signal){
  return firstPlayableStream(streamCandidates(video,isAudio,quality,signal),isAudio,signal)
}

export function pauseTransfer(id, paused) {
  const task = activeAbortControllers.get(id)
  if (!task) return
  task.paused = paused
  if(hasNativeMedia())nativeMedia.transfer({action:'pause',key:mediaKey(id),paused}).catch(()=>{})
  if (!paused) task.resume?.()
  updateDownloadsList(getDownloads().map(d=>d.id===id?{...d,status:paused?'paused':'downloading'}:d))
  notifyListeners()
}
export function running(id){return activeAbortControllers.has(id)}
export function hasTransfers(){return activeAbortControllers.size>0}

/**
 * Start downloading a video with live progress and offline IndexedDB saving
 */
async function bounded(task, ms=30000) {
  let timer
  try {
    return await Promise.race([task,new Promise((_,reject)=>{
      timer=setTimeout(()=>reject(Error('Transfer timed out')),ms)
    })])
  } finally { clearTimeout(timer) }
}

export async function startVideoDownload(video, quality = '720p HD') {
  if (privateMode || !video || !video.id) return false;

  const isAudio = quality.toLowerCase().includes('audio');
  if(running(video.id)||getDownloads().some(d=>d.id===video.id&&d.status==='completed'))return false
  const abortController = new AbortController();
  activeAbortControllers.set(video.id, abortController);
  abortController.signal.addEventListener('abort',()=>abortController.resume?.(),{once:true});

  const initialDownloadEntry = {
    id: video.id,
    title: video.title || 'Untitled Video',
    channel: video.channel?.name || video.channel || 'YouTube Creator',
    channelAvatar: video.channel?.avatar || '',
    thumbnail: video.thumbnail || '',
    duration: video.duration || '10:00',
    quality: quality,
    partial:video.partial,
    isAudioOnly: isAudio,
    fileSize: 'Starting',
    status: slots>=Number(getAppSettings().transferLimit)?'queued':'downloading',
    progress: null,
    downloadedBytes: 0,
    totalBytes: 0,
    speed: 'Starting download...',
    startedAt: Date.now(),
    youtubeEmbedId:video.youtubeEmbedId,
    videoUrl: video.videoUrl || ''
  };

  // Add or update in downloads list
  const currentDownloads = getDownloads().filter(d => d.id !== video.id);
  updateDownloadsList([initialDownloadEntry, ...currentDownloads]);
  notifyListeners();

  // Run download in background
  (async () => {
    try {
      if(!await acquire(abortController.signal))return
      abortController.acquired=true
      if(abortController.signal.aborted)return
      updateDownloadsList(getDownloads().map(d=>d.id===video.id&&d.status==='queued'?{...d,status:'downloading'}:d))
      notifyListeners()
      if(hasNativeMedia()){
        await nativeTransfer(video,isAudio,quality,abortController)
        if(activeAbortControllers.get(video.id)===abortController)activeAbortControllers.delete(video.id)
        notifyListeners()
        return
      }
      const response=await bounded(openStream(video,isAudio,quality,abortController.signal),45000)
      if(abortController.signal.aborted)return
      const range = response.headers.get('content-range')
      const full = range?.match(/^bytes 0-(\d+)\/(\d+)$/i)
      if ((response.status===206 || range) && (!full || +full[1]+1!==+full[2]))
        throw Error('Partial response')
      const encoding=response.headers.get('content-encoding')
      const totalBytes = encoding && encoding!=='identity' ? 0 : Number(full?.[2] || response.headers.get('content-length')) || 0
      const mime = response.headers.get('content-type') || '';
      if (!/^(video|audio)\//i.test(mime) || (isAudio && !mime.startsWith('audio/'))) throw Error('Unsupported stream');

      let completeBlob = null;
      let finalBytes = totalBytes;

      // Check if streaming getReader is available
      if (response.body && typeof response.body.getReader === 'function') {
        let reader = response.body.getReader()
        let attempts=0
        const validator=response.headers.get('etag')
        const checkpoint='partial:'+video.id
        const previous=video.partial
        const resumable=totalBytes>0 && response.url && validator?.startsWith('"')
        if(resumable && previous?.tag===validator && previous.total===totalBytes && previous.url===response.url){
          const prefix=await bounded(getOfflineMedia(checkpoint))
          if(prefix?.size && prefix.type===mime){
            const part=await resumeResponse(response,prefix.size,totalBytes,abortController.signal).catch(()=>null)
            if(part){
              reader.cancel().catch(()=>{})
              reader=part.body.getReader()
              abortController.prefix=prefix
            }
          }
        }
        let receivedBytes = abortController.prefix?.size || 0
        const chunks = receivedBytes?[abortController.prefix]:[]
        if(resumable)abortController.partial={chunks,checkpoint,tag:validator,total:totalBytes,url:response.url,mime}
        let lastTime = Date.now();
        let lastReceived = receivedBytes;
        let currentSpeed = 'Starting';

        while (true) {
          if (abortController.signal.aborted) {
            throw new Error('Download aborted by user');
          }

          if (abortController.paused) await new Promise(resolve=>{abortController.resume=resolve})
          if (abortController.signal.aborted) return
          let packet
          try{
            packet=await bounded(reader.read())
            if(packet.done&&totalBytes&&receivedBytes<totalBytes)throw Error('Incomplete download')
          }catch(err){
            if(!resumable||attempts++>=2||abortController.signal.aborted)throw err
            reader.cancel().catch(()=>{})
            const part=await resumeResponse(response,receivedBytes,totalBytes,abortController.signal)
            if(!part)throw err
            reader=part.body.getReader()
            continue
          }
          const {done,value}=packet
          if (abortController.signal.aborted) return
          if (done) break;

          chunks.push(value);
          receivedBytes += value.length;

          const now = Date.now();
          if (now - lastTime >= 800) {
            const deltaBytes = receivedBytes - lastReceived;
            const deltaTime = (now - lastTime) / 1000;
            currentSpeed = formatSpeed(deltaBytes / deltaTime);
            lastTime = now;
            lastReceived = receivedBytes;

            const pct = totalBytes ? Math.min(99, Math.floor(receivedBytes * 100 / totalBytes)) : null;

            // Update state
            const list = getDownloads();
            const updated = list.map(item => {
              if (item.id === video.id) {
                return {
                  ...item,
                  progress: pct,
                  downloadedBytes: receivedBytes,
                  totalBytes: totalBytes,
                  speed: currentSpeed,
                  eta: totalBytes && deltaBytes?Math.max(0,Math.ceil((totalBytes-receivedBytes)*deltaTime/deltaBytes)):null,
                  fileSize: formatBytes(totalBytes || receivedBytes)
                };
              }
              return item;
            });
            updateDownloadsList(updated);
            notifyListeners();
          }
        }

        finalBytes = receivedBytes > 0 ? receivedBytes : totalBytes;
        completeBlob = new Blob(chunks, { type: mime });
      } else {
        // Fallback for non-streaming or intercepted environments
        const buffer = await bounded(response.arrayBuffer(),120000);
        finalBytes = buffer.byteLength;
        completeBlob = new Blob([buffer], { type: mime });
      }

      if (!completeBlob || completeBlob.size === 0) {
        throw new Error('Received empty media content');
      }

      // Save to IndexedDB
      if(abortController.signal.aborted)return
      if(totalBytes && completeBlob.size!==totalBytes) throw Error('Incomplete download')
      updateDownloadsList(getDownloads().map(item=>item.id===video.id ?
        {...item,status:'saving',progress:null,speed:null,downloadedBytes:finalBytes,fileSize:formatBytes(finalBytes)} : item))
      notifyListeners()
      if(!await bounded(saveOfflineMedia(video.id, completeBlob, mime, abortController.signal),60000))
        throw Error('Could not save. Check free space.')
      if(abortController.signal.aborted)return

      if(video.partial)deleteOfflineMedia('partial:'+video.id)
      // Mark completed
      const list = getDownloads();
      const updated = list.map(item => {
        if (item.id === video.id) {
          return {
            ...item,
            status: 'completed',partial:undefined,
            progress: 100,
            downloadedBytes: finalBytes,
            totalBytes: finalBytes,
            fileSize: formatBytes(finalBytes),
            downloadedAt: Date.now(),
            isAudioOnly: isAudio,
            speed: null
          };
        }
        return item;
      });
      updateDownloadsList(updated);
      activeAbortControllers.delete(video.id);
      notifyListeners();

    } catch (err) {
      if (abortController.signal.aborted) {
        console.log(`Download cancelled for ${video.id}`);
        return;
      }
      console.warn(`Download encountered issue for ${video.id}:`, err);
      let partial=video.partial
      if(abortController.partial){
        const {chunks,checkpoint,...meta}=abortController.partial
        const blob=new Blob(chunks,{type:meta.mime})
        if(blob.size && blob.size<meta.total && await bounded(saveOfflineMedia(checkpoint,blob,meta.mime,abortController.signal),10000).catch(()=>false))partial=meta
      }
      if(abortController.signal.aborted)return
      abortController.abort()
      // Mark as error
      const list = getDownloads();
      const updated = list.map(item => {
        if (item.id === video.id) {
          return {
            ...item,
            status: 'error',partial,
            speed: null,
            errorMsg: err.message || 'Interrupted', progress:null
          };
        }
        return item;
      });
      updateDownloadsList(updated);
      activeAbortControllers.delete(video.id);
      notifyListeners();
    }finally{
      if(abortController.acquired){slots--;drain()}
    }
  })();

  return true;
}

/**
 * Cancel an in-progress download
 */
export function cancelVideoDownload(videoId) {
  if(hasNativeMedia())nativeMedia.transfer({action:'remove',key:mediaKey(videoId)}).catch(()=>{})
  if (activeAbortControllers.has(videoId)) {
    activeAbortControllers.get(videoId).abort();
    activeAbortControllers.delete(videoId);
  }

  // Remove from downloads list and IndexedDB
  const list = getDownloads().filter(d => d.id !== videoId);
  updateDownloadsList(list);
  deleteOfflineMedia(videoId);
  deleteOfflineMedia("partial:"+videoId);
  notifyListeners();
}

/**
 * Remove a completed download
 */
export async function removeVideoDownload(videoId) {
  cancelVideoDownload(videoId);
  await deleteOfflineMedia(videoId);
}

/**
 * Load offline playable URL for a downloaded video
 */
export async function getOfflinePlayableUrl(videoId) {
  const blob = await getOfflineMedia(videoId);
  if (blob) {
    return URL.createObjectURL(blob);
  }
  return null;
}


export async function eraseMedia(){
  if(hasNativeMedia())await Promise.all(getDownloads().filter(d=>d.nativeFile||running(d.id)).map(d=>nativeMedia.transfer({action:'remove',key:mediaKey(d.id)})))
  dbInstance?.close()
  dbInstance=null
  return new Promise((resolve,reject)=>{
    const req=indexedDB.deleteDatabase(DB_NAME)
    req.onsuccess=()=>resolve()
    req.onerror=req.onblocked=()=>reject(Error('Close other NeXTube windows and retry.'))
  })
}

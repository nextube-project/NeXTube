import test from 'node:test'
import assert from 'node:assert/strict'
import {uniqueVideos,validateSettings} from '../src/services/profiles.js'
test('deduplication handles aliases and bad entries',()=>{
 assert.deepEqual(uniqueVideos([null,{id:'a'},{id:'b',youtubeEmbedId:'a'},{id:'c'},{id:'c'}]),[{id:'a'},{id:'c'}])
})
test('settings import rejects unknown formats and unsafe values',()=>{
 const defaults={theme:'dark',preferredSpeed:1}
 const load=settings=>validateSettings({format:'nextube-settings-1',settings},defaults)
 assert.throws(()=>load({theme:'unsupported'}))
 assert.throws(()=>load({preferredSpeed:100}))
 assert.throws(()=>validateSettings({},defaults))
 assert.deepEqual(load({theme:'system',extra:'x'}),{theme:'system'})
})
test('main profile upgrade, switching, private mode and large encrypted writes',async()=>{
 const data=new Map()
 const disk={getItem:k=>data.get(k),setItem:(k,v)=>data.set(k,String(v)),removeItem:k=>data.delete(k)}
 Object.defineProperty(globalThis,'localStorage',{value:disk,configurable:true})
 const main=await import('../src/services/profiles.js?main')
 main.profileStore.setItem('history','original')
 const id=main.createProfile('Work')
 assert.throws(()=>main.createProfile('work'))
 disk.setItem('nx.active',id)
 const other=await import('../src/services/profiles.js?other')
 assert.equal(other.profileStore.getItem('history'),undefined)
 other.profileStore.setItem('history','second')
 globalThis.sessionStorage={getItem:()=> '1'}
 const guest=await import('../src/services/profiles.js?guest')
 guest.profileStore.setItem('history','anonymous')
 assert.equal(main.profileStore.getItem('history'),'original')
 assert.equal(other.profileStore.getItem('history'),'second')
 assert.ok(![...data.values()].includes('anonymous'))
 const secure=await import('../src/services/secureStorage.js')
 const large='large'.repeat(60000)
 secure.secureSetSync('large',large)
 await secure.flushWrites()
 assert.match(data.get('large'),/^enc_v1:/)
 const reopened=await import('../src/services/secureStorage.js?large')
 await reopened.initializeSecureStorage(['large'])
 assert.equal(reopened.secureGetSync('large',null),large)
})
test('settings backup validates language, playback and download choices',()=>{
 const defaults={language:'en',defaultQuality:'Auto',downloadQuality:'Ask',gestures:true,showBadge:true}
 const restore=settings=>validateSettings({format:'nextube-settings-1',settings},defaults)
 const changed={language:'kn',defaultQuality:'480p',downloadQuality:'720p HD',gestures:false,showBadge:false}
 assert.deepEqual(restore(changed),changed)
 for(const key of Object.keys(defaults))assert.throws(()=>restore({[key]:'invalid'}))
})

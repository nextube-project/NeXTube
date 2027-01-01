import test from 'node:test';
import assert from 'node:assert/strict';
import { mergeInbox, sameChannel, markRead } from '../src/services/inbox.js';
import { PLAYER_ORIGIN, isActivePlayer } from '../src/services/playerMessages.js';
import { APP_VERSION, APP_BUILD, checkForAppUpdate, GITHUB_RELEASES_URL, isNewerVersion } from '../src/services/updateService.js';
import { fetchSubscriptionsFeed } from '../src/services/youtubeApi.js';

const channel = { name: 'Example', id: 'UC' + 'a'.repeat(22) };
const video = { id: 'a', title: 'A video', channel };
test('deduplicate inbox and preserve read status', () => {
  const items = mergeInbox([], [video, video], [channel]);
  assert.equal(items.length, 1);
  assert.equal(mergeInbox(markRead(items, 'a'), [video], [channel])[0].unread, false);
  assert.deepEqual(mergeInbox(items, [video], []), []);
});
test('same name with a different channel ID is excluded', () => {
  assert.equal(sameChannel(channel, { ...channel, id: 'UC' + 'z'.repeat(22) }), false);
  assert.ok(sameChannel(channel, { name: ' example ' }));
});
test('inbox is bounded and respects mark all', () => {
  const items = mergeInbox([], Array.from({length:45}, (_,i)=>({...video,id:String(i)})), [channel]);
  assert.equal(items.length, 30);
  assert.ok(markRead(items).every(item => !item.unread));
});
test('only the active embedded player can send state changes', () => {
  const source = {};
  const frame = {contentWindow:source};
  assert.ok(isActivePlayer({source,origin:PLAYER_ORIGIN}, frame));
  assert.ok(!isActivePlayer({source,origin:'https://other.invalid'}, frame));
  assert.ok(!isActivePlayer({source:{},origin:PLAYER_ORIGIN}, frame));
  assert.ok(!isActivePlayer({source:null,origin:PLAYER_ORIGIN}, null));
});
test('stable versions compare numerically', () => {
  assert.ok(APP_VERSION && APP_BUILD > 0);
  assert.ok(isNewerVersion('v1.10.0', '1.9.9'));
  assert.ok(!isNewerVersion('v2.0.0-beta', '1.0.2'));
  assert.ok(!isNewerVersion(APP_VERSION,APP_VERSION));
});
function stub(t, data) {
  t.mock.method(globalThis,'fetch',async url => ({ok:true, json:async()=>data(url)}));
}
test('release asset must belong to project and version', async t => {
  const url = 'https://github.com/nextube-project/NeXTube/releases/download/v5.0.0/example.apk';
  const asset = {name:'example.apk',browser_download_url:url};
  stub(t,()=>({tag_name:'v5.0.0',assets:[asset]}));
  assert.equal((await checkForAppUpdate(true)).downloadUrl,url);
  for (const bad of [url.replace('github.com','other.invalid'),url.replace('v5','v4')]) {
    asset.browser_download_url = bad;
    assert.equal((await checkForAppUpdate(true)).downloadUrl,GITHUB_RELEASES_URL);
  }
});
test('offline or stale mirror never reports up to date', async t => {
  stub(t,()=>({version:'1.0.0'}));
  assert.equal((await checkForAppUpdate(true)).reason,'unavailable');
});
test('newer mirror can still provide a fallback', async t => {
  stub(t,()=>({version:'9.0.0'}));
  assert.ok((await checkForAppUpdate(true)).hasUpdate);
});
test('ignore unrelated search results and refresh stale subscription data', async t => {
  let n = 1;
  stub(t,()=>({contents:{sectionListRenderer:{contents:[{itemSectionRenderer:{contents:
    ['Example','Other'].map(name=>({videoRenderer:{videoId:name+n,ownerText:{runs:[{text:name}]}}}))
  }}]}}}));
  const load = async force => (await fetchSubscriptionsFeed([channel],force)).map(v=>v.id);
  assert.deepEqual(await load(false),['Example1']);
  n++;
  assert.deepEqual(await load(true),['Example2']);
});

test('rapid read changes persist across storage reload', async t => {
  const values = new Map();
  const previous = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true, value:{
    getItem:key => values.get(key) ?? null, setItem:(k,v)=>values.set(k,v)
  }});
  t.after(() => {
    if (previous) Object.defineProperty(globalThis,'localStorage',previous);
    else delete globalThis.localStorage;
  });
  const { secureSetSync } = await import('../src/services/secureStorage.js');
  const items = mergeInbox([], [video], [channel]);
  secureSetSync('inbox',items);
  secureSetSync('inbox',markRead(items));
  for(let i=0;i<100 && !values.has('inbox');i++) await new Promise(done => setTimeout(done,5));
  assert.match(values.get('inbox'),/^enc_v1:/);
  const reopened = await import('../src/services/secureStorage.js?reload');
  await reopened.initializeSecureStorage(['inbox']);
  assert.equal(reopened.secureGetSync('inbox',[])[0].unread,false);
});

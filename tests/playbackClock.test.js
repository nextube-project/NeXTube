import test from 'node:test'
import assert from 'node:assert/strict'
import {durationSeconds,sampleSeek} from '../src/services/playbackClock.js'
test('a playing seek ignores old and frozen timestamps',()=>{
  const pending={target:155,resume:true}
  for(const time of [5,155,155,5])assert.notEqual(sampleSeek(pending,time,true),'accept')
  assert.equal(sampleSeek(pending,155.5,true),'accept')
  assert.equal(sampleSeek({target:30,resume:false},30,false),'accept')
})
test('duration follows media metadata',()=>{
  assert.equal(durationSeconds('23:33'),1413)
  assert.equal(durationSeconds('3 minutes 2 seconds'),182)
  assert.equal(durationSeconds('Live'),0)
})

import {frameStalled} from '../src/services/playbackClock.js'
test('frozen video frames are detected while unsupported counters are ignored',()=>{
  const frame={}
  assert.equal(frameStalled(frame,12,0),false)
  assert.equal(frameStalled(frame,12,7999),false)
  assert.equal(frameStalled(frame,12,8000),true)
  assert.equal(frameStalled(frame,13,8300),false)
  assert.equal(frameStalled(frame,undefined,18000),false)
  assert.equal(frameStalled(frame,0,27000),false)
})

test('delayed high-speed seek samples can settle without a reload',()=>{
  const p={target:155,started:Date.now()-2500,rate:2,resume:true}
  assert.equal(sampleSeek(p,6,true),'ignore')
  assert.equal(sampleSeek(p,159,true),'wait')
  assert.equal(sampleSeek(p,159.5,true),'accept')
})

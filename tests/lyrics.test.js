import test from 'node:test'
import assert from 'node:assert/strict'
import {lineAt,parseLrc} from '../src/services/lyrics.js'
test('LRC handles offsets, repeated timestamps and jumping backwards',()=>{
 const lines=parseLrc('[offset:-200]\\n[00:12.50][00:02.00]A\\n[00:07]B')
 assert.deepEqual(lines.map(x=>x.at),[1.8,6.8,12.3])
 assert.equal(lineAt(lines,0),-1)
 assert.equal(lineAt(lines,19),2)
 assert.equal(lineAt(lines,6.8),1)
 assert.deepEqual(parseLrc('[ar:metadata]'),[])
})

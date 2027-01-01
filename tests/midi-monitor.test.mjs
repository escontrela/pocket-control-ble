import test from 'node:test';
import assert from 'node:assert/strict';
import {describeMidi,MidiCapture} from '../dist/js/midi-monitor.js';

test('clock and other system messages are visible without a channel and never captured',()=>{
 for(const byte of [0xf8,0xfa,0xfb,0xfc,0xfe,0xff]){
  const event=describeMidi([byte]);assert.equal(event.capturable,false);assert.ok(!event.label.includes('Ch '));
 }
 assert.equal(describeMidi([0xf8]).label,'MIDI Clock');
 assert.equal(describeMidi([0xf2,1,2]).label,'Song Position');
});
test('syntactically valid CC, PC and note messages can be captured without changing bytes',()=>{
 for(const b of [[0xb0,80,127],[0xbf,83,0],[0xcf,2],[0x90,60,127],[0x80,60,0]]){
  const event=describeMidi(b);assert.equal(event.capturable,true);assert.match(event.label,/Ch /);assert.equal(event.hex,b.map(x=>x.toString(16).padStart(2,'0').toUpperCase()).join(' '));
 }
});
test('unsupported, malformed and reserved channel-mode events cannot complete capture',()=>{
 for(const b of [[],[0x01],[0xb0,80],[0xb0,80,0,0],[0xb0,128,127],[0xc0],[0xc0,1,2],[0xb0,120,0],[0xb0,127,0],[0xa0,60,100],[0xe0,0,64],[0xd0,42]])assert.equal(describeMidi(b).capturable,false);
 assert.equal(describeMidi([0xe5,0,64]).label,'Pitch Bend · Ch 6');
});
test('clock before CC80 leaves capture armed; only CC80 completes one capture',()=>{
 const c=new MidiCapture(),port={};c.select(port);assert.equal(c.toggle(),true);
 assert.equal(c.offer(port,describeMidi([0xf8])),false);assert.equal(c.armed,true);assert.equal(c.event,'');
 assert.equal(c.offer(port,describeMidi([0xb0,80,127])),true);assert.equal(c.event,'B0 50 7F');assert.equal(c.armed,false);
 assert.equal(c.offer(port,describeMidi([0xb0,81,127])),false);assert.equal(c.event,'B0 50 7F');
});
test('switching, disconnecting, replacing or stale port never inherits armed state',()=>{
 const c=new MidiCapture(),a={},b={},data=describeMidi([0xb0,80,127]);c.select(a);c.toggle();
 c.select(a);assert.equal(c.armed,true);c.select(b);assert.equal(c.armed,false);
 assert.equal(c.offer(b,data),false);c.toggle();assert.equal(c.offer(a,data),false);assert.equal(c.armed,true);
 assert.equal(c.offer(b,data),true);c.select(null);assert.equal(c.event,'');assert.equal(c.toggle(),false);
 c.select(a);assert.equal(c.offer(a,data),false);
});
test('rearming discards previous captured bytes and cancellation cannot produce a mapping',()=>{
 const c=new MidiCapture(),port={};c.select(port);c.toggle();c.offer(port,describeMidi([0xc0,1]));
 c.toggle();assert.equal(c.event,'');assert.equal(c.toggle(),false);assert.equal(c.event,'');
});

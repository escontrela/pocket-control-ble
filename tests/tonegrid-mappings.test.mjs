import test from 'node:test';
import assert from 'node:assert/strict';
import {ToneGridMappings,STORAGE_KEY,exportMappings,parseMappingFile,planMappingImport} from '../dist/js/tonegrid-mappings.js';
const entry=(bank,tone,event=null,effects='')=>({bank,tone,event,effects});
function store(initial=null){
 let raw=initial;
 const storage={getItem:k=>{assert.equal(k,STORAGE_KEY);return raw},setItem:(k,value)=>{assert.equal(k,STORAGE_KEY);raw=value}};
 return {service:new ToneGridMappings(storage),raw:()=>raw,storage};
}
test('legacy exports and storage migrate without losing captured events',()=>{
 const legacy={format:'qct4-tonegrid-mapping-v1',maps:[{bank:11,tone:'Lead',event:'b0 50 7f'}]};
 const expected=[entry(11,'Lead','B0 50 7F')];
 assert.deepEqual(parseMappingFile(legacy),expected);
 assert.deepEqual(store(JSON.stringify(legacy.maps)).service.read(),expected);
});
test('draft with named effects round-trips across browsers and accepts later MIDI capture',()=>{
 const a=store(),b=store();
 a.service.save(entry(11,'Lead',null,'Drive → Delay'));
 const file=exportMappings(a.service.read()),preview=b.service.preview(file);
 assert.deepEqual(b.service.import(file,preview),a.service.read());
 assert.equal(b.service.read()[0].event,null);
 b.service.save(entry(11,'Lead','C0 02','Drive → Delay'));
 assert.deepEqual(b.service.read(),[entry(11,'Lead','C0 02','Drive → Delay')]);
});
test('repeated import is idempotent and preserves local mapping if bank or event conflicts',()=>{
 const a=store();a.service.save(entry(11,'Clean','B0 50 7F'));
 const file=exportMappings([entry(11,'Changed'),entry(12,'Lead','B0 50 7F'),entry(13,'Crunch','C0 07')]);
 const plan=a.service.preview(file);assert.equal(plan.conflicts.length,2);
 assert.deepEqual(plan.added,[entry(13,'Crunch','C0 07')]);
 a.service.import(file,plan);
 const next=a.service.preview(file);assert.equal(next.added.length,0);assert.equal(next.identical.length,1);
 const before=a.raw();a.service.import(file,next);assert.equal(a.raw(),before);
 assert.equal(a.service.read()[0].tone,'Clean');
});
test('invalid file is rejected atomically: bad ID, type, duplicate, system event, oversized text',()=>{
 const a=store();a.service.save(entry(11,'Clean'));
 for(const maps of [[entry(26,'bad')],[entry(1,'')],[entry(12,'bad','F8')],[entry(12,'bad','B0 78 7F')],[entry(12,'bad','C0 FF')],[entry(12,'bad'),entry(12,'dup')],[entry(12,'bad','C0 01'),entry(13,'dup','C0 01')],[entry(1,'a'.repeat(81))],[entry(1,'a',null,'x'.repeat(241))]]){
  const before=a.raw();
  assert.throws(()=>a.service.preview({format:'qct4-tonegrid-mapping-v2',maps}));
  assert.equal(a.raw(),before);
 }
 assert.throws(()=>a.service.preview({format:'preset-backup',maps:[]}));
});
test('stale preview cannot overwrite an intervening edit',()=>{
 const a=store(),file=exportMappings([entry(11,'Clean')]);const preview=a.service.preview(file);
 a.service.save(entry(11,'Local'));
 assert.throws(()=>a.service.import(file,preview),/han cambiado/);
 assert.equal(a.service.read()[0].tone,'Local');
});
test('duplicate event save is rejected before storage writes and malformed local state is not reset',()=>{
 const a=store();a.service.save(entry(10,'Clean','C0 01'));const before=a.raw();
 assert.throws(()=>a.service.save(entry(11,'Lead','C0 01')),/duplicado/);
 assert.equal(a.raw(),before);
 const b=store('invalid');assert.throws(()=>b.service.save(entry(10,'Clean')));assert.equal(b.raw(),'invalid');
});
test('no hardware journal key is accessed by association workflow',()=>{
 const a=store();a.service.save(entry(10,'Clean'));a.service.remove(10);assert.deepEqual(a.service.read(),[]);
 assert.deepEqual(planMappingImport([],[]).maps,[]);
});

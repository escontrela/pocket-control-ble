import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';

// Exercise the actual browser entry-point handlers with a synthetic MIDI input.
// No real Bluetooth/MIDI permissions or events are required in CI.
class Element {
 children=[];value='';disabled=false;textContent='';className='';classList={toggle(){}};
 constructor(tag){this.tagName=tag}
 setAttribute(){}
 addEventListener(name,fn){this['on'+name]=fn}
 append(...children){this.children.push(...children)}
 replaceChildren(...children){this.children=children;this.value=children[0]?.value??''}
 get valueAsNumber(){return this.value===''?NaN:Number(this.value)}
 get options(){return this.children}
 get firstElementChild(){return this.children[0]}
 querySelector(s){const child=this.children.find(c=>'.'+c.className===s);if(child)child.remove=()=>{this.children=this.children.filter(x=>x!==child)};return child??null}
}
test('real app handler ignores F8, logs it correctly and disarms on input change/loss',async()=>{
 const html=readFileSync(new URL('../dist/index.html',import.meta.url),'utf8');
 const nodes=new Map([...html.matchAll(/id="([^"]+)"/g)].map(m=>[m[1],new Element('div')]));
 const p1={id:'a',name:'A',state:'connected'},p2={id:'b',name:'B',state:'connected'};
 const access={inputs:new Map([[p1.id,p1],[p2.id,p2]])};
 Object.defineProperty(globalThis,'navigator',{value:{requestMIDIAccess:async()=>access},configurable:true});
 globalThis.document={getElementById:id=>nodes.get(id),createElement:tag=>new Element(tag),querySelectorAll:()=>[]};
 const storage=new Map();globalThis.localStorage={getItem:k=>storage.get(k)??null,setItem:(k,v)=>storage.set(k,v)};
 globalThis.confirm=()=>true;
 await import('../dist/js/app.js');
 const $=id=>nodes.get(id);$('map-bank').value='11';
 await $('midi-enable').onclick();
 const select=id=>{$('midi-ports').value=id;$('midi-ports').onchange()};
 select('a');$('map-tone').value='Clean';$('map-tone').oninput();$('capture-event').onclick();
 p1.onmidimessage({data:new Uint8Array([0xf8])});
 assert.equal($('map-event').value,'');assert.equal($('map-add').disabled,true);assert.match($('capture-event').textContent,/Esperando/);
 assert.match($('midi-log').children.at(-1).textContent,/MIDI Clock · F8/);assert.doesNotMatch($('midi-log').children.at(-1).textContent,/Ch /);
 p1.onmidimessage({data:new Uint8Array([0xb0,80,127])});
 assert.equal($('map-event').value,'B0 50 7F');assert.equal($('map-add').disabled,false);
 $('capture-event').onclick();const stale=p1.onmidimessage;select('b');
 stale({data:[0xb0,82,127]});p2.onmidimessage({data:[0xb0,81,127]});
 assert.equal($('map-event').value,'');assert.doesNotMatch($('capture-event').textContent,/Esperando/);assert.equal($('map-add').disabled,false); // an unverified draft can be saved offline
 $('capture-event').onclick();p2.state='disconnected';access.onstatechange();
 assert.equal($('capture-event').disabled,true);assert.equal($('map-event').value,'');assert.equal(p2.onmidimessage,null);
 p2.state='connected';access.onstatechange();select('b');p2.onmidimessage({data:[0xb0,83,127]});assert.equal($('map-event').value,'');
 // Save the named mapping without any event, then capture one later for the same ID.
 $('map-effects').value='Compressor → Delay';$('map-add').onclick();
 let saved=JSON.parse(storage.get('qct4-tonegrid-mapping-v1'));
 assert.deepEqual(saved,[{bank:11,tone:'Clean',effects:'Compressor → Delay',event:null}]);
 assert.match($('map-list').children[0].children[3].textContent,/no verificado/);
 $('map-list').children[0].children[4].children[0].onclick();
 $('capture-event').onclick();p2.onmidimessage({data:[0xb0,81,127]});$('map-add').onclick();
 saved=JSON.parse(storage.get('qct4-tonegrid-mapping-v1'));
 assert.deepEqual(saved,[{bank:11,tone:'Clean',effects:'Compressor → Delay',event:'B0 51 7F'}]);
 // Real file handler imports v1 only into a different ID; conflicts never overwrite.
 const v1={format:'qct4-tonegrid-mapping-v1',maps:[{bank:11,tone:'Conflict',event:'C0 03'},{bank:12,tone:'Lead',event:'C0 04'}]};
 await $('map-file').onchange({target:{files:[{size:1024,text:async()=>JSON.stringify(v1)}],value:'file'}});
 saved=JSON.parse(storage.get('qct4-tonegrid-mapping-v1'));
 assert.equal(saved.length,2);assert.equal(saved[0].tone,'Clean');assert.equal(saved[1].tone,'Lead');
 assert.match($('map-message').textContent,/1 conflictos/);
 const first=storage.get('qct4-tonegrid-mapping-v1');
 await $('map-file').onchange({target:{files:[{size:10,text:async()=>'{bad'}],value:'file'}});
 assert.equal(storage.get('qct4-tonegrid-mapping-v1'),first);
});

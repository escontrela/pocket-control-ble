import {BleTransport,DemoTransport} from './transport.js';
import {Preset,MIDI_TYPES} from './preset.js';
import {SafeSave,SaveJournal,validateSave,supportedIdentity,disconnectNotice} from './safe-save.js';
import {describeMidi,MidiCapture} from './midi-monitor.js';
import {ToneGridMappings,exportMappings} from './tonegrid-mappings.js';
const $=id=>document.getElementById(id);
let transport=null,source='none',list=[],active=null,original=null,draft=null,selected=0,busy=false,midiAccess=null,midiInput=null,bank='user',identity=null,deviceKey=null;
let storage;try{storage=localStorage}catch{storage={getItem(){throw Error('Almacenamiento local no disponible')},setItem(){throw Error('Almacenamiento local no disponible')}}}const journal=new SaveJournal(storage);
const buttons=['connect','demo','refresh','disconnect','template','reset','backup','export','save','import','user-bank','factory-bank','rename','verify','recovery','copy-backup'];
function msg(s,err=false){$('message').textContent=s;$('message').classList.toggle('error',err)}
function status(kind,label,detail=''){$('status-dot').className='dot '+kind;$('status').textContent=label;$('identity').textContent=detail}
const changed=()=>Boolean(original&&draft&&!draft.same(original));
function sync(){
 const ready=!!draft,connected=!!transport?.connected;
 for(const id of buttons)$(id).disabled=busy;
 $('connect').disabled=busy||!navigator.bluetooth||connected;
 $('demo').disabled=busy||connected;
 $('refresh').disabled=busy||!connected;$('disconnect').disabled=busy||!connected;
 for(const id of ['template','backup','export'])$(id).disabled=busy||!ready; $('template').disabled ||= Boolean(ready&&draft.id<10);
 $('reset').disabled=busy||!changed();
 const user=ready&&draft.id>=10&&draft.id<=25;
 let record=null,journalError=false;try{if(deviceKey)record=journal.get(deviceKey)}catch{journalError=true}
 const pending=record?.status==='pending';
 $('user-bank').disabled=busy||!connected;$('factory-bank').disabled=busy||!connected;
 $('user-bank').setAttribute('aria-pressed',String(bank==='user'));$('factory-bank').setAttribute('aria-pressed',String(bank==='factory'));
 $('rename').disabled=busy||!user;$('copy-backup').disabled=busy||!user;
 $('verify').disabled=busy||source!=='ble'||!pending||!connected;
 $('recovery').disabled=busy||!record;
 let saveError='';if(changed()&&(source==='ble'||source==='demo')){try{validateSave(original,draft)}catch(e){saveError=e.message}}
 const canLive=source==='ble'&&connected&&supportedIdentity(identity)&&user&&!pending&&!journalError&&!saveError;
 $('save').disabled=busy||!changed()||!(source==='demo'&&user&&!saveError||canLive);
 $('save').textContent=source==='demo'?'Guardar simulación':'Guardar preset';
 $('save').title=saveError||(!canLive&&source==='ble'?'Preset activo de usuario, firmware compatible y sin escritura pendiente':'');
 $('save-note').textContent=pending?'Escritura pendiente de verificación. Reconecta el mismo pedal y utiliza Verificar último envío. No se puede repetir el guardado.':journalError?'No se pudo acceder al respaldo local. El guardado físico está bloqueado.':saveError||'Guardado físico: V02 / V1.0.9, solo preset activo de usuario. Backup y confirmación obligatorios. Momentary CC validado; otros modos y tipos son experimentales. Fábrica y EXP se conservan sin cambios.';

 $('dirty').textContent=ready?(changed()?draft.diff(original)+(draft.diff(original)===1?' byte editado':' bytes editados'):'Sin cambios'):'Sin datos';
 $('dirty').classList.toggle('changed',changed());
 $('preset-title').textContent=ready?String(draft.id).padStart(2,'0')+' / '+draft.name:'Sin preset';
 $('device-screen').textContent=ready?String(draft.id).padStart(2,'0'):'--';
 const sw=ready?draft.switches():null;
 document.querySelectorAll('[data-switch]').forEach((b,i)=>{b.disabled=busy||!ready;b.classList.toggle('selected',ready&&i===selected);b.setAttribute('aria-pressed',String(ready&&i===selected));const g=sw?.[i].groups[0][0];b.querySelector('small').textContent=g?(MIDI_TYPES[g.status]??'MIDI')+' '+g.number:'—'});
 renderList();
}
function renderList(){
 const host=$('presets');host.replaceChildren();$('count').textContent=list.length+' / '+(bank==='factory'?10:16);
 if(!list.length){const p=document.createElement('p');p.className='muted small';p.textContent='A la espera de conexión.';host.append(p);return}
 for(const p of list){const b=document.createElement('button');b.className='preset'+(draft?.id===p.id?' active':'');b.disabled=busy||!transport?.connected;b.dataset.preset=String(p.id);
  for(const [text,cls] of [[String(p.id).padStart(2,'0'),'number'],[p.name,'pname'],[active===p.id?'ACTIVO':'','active-label']]){const e=document.createElement('span');e.className=cls;e.textContent=text;b.append(e)}
  b.onclick=()=>load(p.id);host.append(b)}
}
function canDiscard(){return !changed()||confirm('Hay cambios locales sin guardar. ¿Descartarlos?')}
async function run(fn){if(busy)return;busy=true;sync();try{await fn()}catch(e){msg(e.message||String(e),true)}finally{busy=false;renderControls();sync()}}
async function connect(demo){if(!canDiscard())return;await run(async()=>{
 const connection=demo?new DemoTransport():new BleTransport(()=>{
  if(transport!==connection)return;
  deviceKey=connection.deviceKey??deviceKey;
  source='offline';transport=null;status('','Desconectado','Edición local conservada');
  const notice=disconnectNotice(journal,deviceKey);msg(notice.text,notice.error);sync()
 });transport=connection;
 try{msg(demo?'Abriendo simulador…':'Selecciona Pocket Control BLE en el diálogo de Chrome.');await transport.connect();source=demo?'demo':'ble';
 identity=await transport.identity();deviceKey=demo?null:transport.deviceKey;status(demo?'demo':'live',demo?'SIMULACIÓN':'Conectado',identity.name+' · '+identity.hardware+' / '+identity.firmware);bank='user';await readLibrary();if(!demo){try{if(journal.get(deviceKey)?.status==='pending')await verifyLast()}catch(e){msg('Conectado, pero falta verificar el envío anterior: '+e.message,true)}}
 }catch(e){transport?.disconnect();transport=null;source='offline';status('','Desconectado');throw e}
})}
async function readLibrary(){msg('Leyendo presets '+(bank==='factory'?'de fábrica':'de usuario')+' y preset activo…');const found=bank==='factory'?await transport.factory():await transport.list();const current=await transport.current();const id=found.some(p=>p.id===current)?current:found[0]?.id;const next=id!==undefined?await transport.read(id):null;list=found;active=current;original=next;draft=next?new Preset(next.bytes):null;selected=0;msg(source==='demo'?'Simulación iniciada: no existe conexión física.':'Lectura BLE completada. '+(bank==='factory'?'Presets de fábrica: consulta y exportación.':'Los cambios son locales hasta pulsar Guardar.'))}
async function load(id){if(!canDiscard())return;await run(async()=>{msg('Leyendo preset '+id+'…');original=await transport.read(id);draft=new Preset(original.bytes);selected=0;msg('Preset '+id+' cargado. No se modificó el banco activo.')})}
function el(tag,props={},children=[]){const x=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='text')x.textContent=v;else if(k==='class')x.className=v;else if(k.startsWith('on'))x.addEventListener(k.slice(2),v);else x[k]=v}for(const c of children)x.append(c);return x}
function label(t,control){return el('label',{},[document.createTextNode(t),control])}
function select(items,value,handler){const s=el('select',{disabled:busy,onchange:e=>handler(+e.target.value)});for(const [v,t] of items)s.add(el('option',{value:String(v),text:t}));s.value=String(value);return s}
function number(v,min,max,handler){return el('input',{type:'number',min,max,step:1,value:v,disabled:busy,onchange:e=>{const n=e.target.valueAsNumber;if(Number.isInteger(n)&&n>=min&&n<=max)handler(n);else{e.target.value=v;msg('Valor fuera de rango ('+min+'–'+max+')',true)}}})}
function update(fn){try{if(draft.id<10)throw Error('Presets de fábrica: solo lectura');const s=draft.switches()[selected];fn(s);draft=draft.edit(selected,s);msg('Cambios locales. Exporta o guarda en simulación.');renderControls();sync()}catch(e){msg(e.message,true);renderControls()}}
function renderControls(){
 const host=$('controls');host.replaceChildren();if(!draft){host.append(el('div',{class:'empty',text:'Selecciona un preset. Los pulsadores y los grupos MIDI aparecerán aquí.'}));return}
 const s=draft.switches()[selected];
 const head=el('div',{class:'control-head'});
 head.append(el('b',{text:'FOOTSWITCH '+s.button}),label('Modo',select([[0,'Empty'],[1,'Single'],[2,'Toggle'],[3,'Momentary'],[4,'Hold']],s.mode,v=>update(d=>{d.mode=v;d.interval=Math.max(2,Math.min(400,d.interval))}))),label('Intervalo',number(Math.max(2,Math.min(400,s.interval)),2,400,v=>update(d=>d.interval=v))));
 host.append(head);const groups=el('div',{class:'groups'});
 for(let g=0;g<2;g++){
  const block=el('div',{class:'group'},[el('h3',{text:'Grupo '+(g?'B':'A')+(s.mode===3?(g?' · Soltar':' · Pisar'):'')})]);
  if(!s.groups[g].length)block.append(el('p',{class:'small muted',text:'Sin mensajes'}));
  for(const c of s.groups[g]){
   const edit=(key,value)=>update(d=>{d.interval=Math.max(2,Math.min(400,d.interval));d.groups[g].find(x=>x.slot===c.slot)[key]=value});
   const types=Object.entries(MIDI_TYPES).map(([v,t])=>[+v,t]);if(!types.some(x=>x[0]===c.status))types.push([c.status,'0x'+c.status.toString(16)]);
   block.append(el('div',{class:'message-row'},[label('Tipo',select(types,c.status,v=>edit('status',v))),label('Canal',number(c.channel,1,16,v=>edit('channel',v))),label('Nº',number(c.number,0,127,v=>edit('number',v))),label('Valor',number(c.value,0,127,v=>edit('value',v))),el('button',{text:'×',title:'Eliminar mensaje',disabled:busy,onclick:()=>update(d=>{d.interval=Math.max(2,d.interval);d.groups[g]=d.groups[g].filter(x=>x.slot!==c.slot)})})]))
   if(s.groups[g].length>1){const move=direction=>{if(draft.id<10)return;draft=draft.reorder(selected,g,c.slot,direction);renderControls();sync()};block.append(el('div',{class:'reorder-row'},[el('span',{text:'Mensaje '+(c.slot+1)}),el('button',{text:'↑',title:'Subir mensaje',disabled:busy||s.groups[g][0].slot===c.slot,onclick:()=>move(-1)}),el('button',{text:'↓',title:'Bajar mensaje',disabled:busy||s.groups[g].at(-1).slot===c.slot,onclick:()=>move(1)})]))}
  }
  block.append(el('button',{text:'+ Mensaje',disabled:busy||s.groups[g].length>=16,onclick:()=>update(d=>{d.interval=Math.max(2,d.interval);const slot=Array.from({length:16},(_,i)=>i).find(i=>!d.groups[g].some(x=>x.slot===i));d.groups[g].push({slot,channel:1,status:176,number:80+selected,value:g?0:127})})}));groups.append(block)
 }
 host.append(groups);if(draft.id<10)host.querySelectorAll('input,select,button').forEach(e=>e.disabled=true);
}
function download(p,suffix){const blob=new Blob([JSON.stringify(p.toBackup(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a',{href:url,download:'qct4-preset-'+p.id+'-'+suffix+'.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('connect').onclick=()=>connect(false);$('demo').onclick=()=>connect(true);
$('disconnect').onclick=()=>{transport?.disconnect();transport=null;source='offline';status('','Desconectado','Edición local conservada');msg('Desconectado. Los datos quedan en esta sesión.');sync()};
$('refresh').onclick=()=>{if(canDiscard())run(readLibrary)};
for(const [id,target] of [['user-bank','user'],['factory-bank','factory']])$(id).onclick=()=>{if(bank!==target&&canDiscard())run(async()=>{const before=bank;bank=target;try{await readLibrary()}catch(e){bank=before;throw e}})};
$('rename').onclick=()=>{if(!draft||draft.id<10)return;const name=prompt('Nombre de preset (máximo 24 bytes UTF-8)',draft.name);if(name!==null){try{draft=draft.rename(name);msg('Nombre editado localmente.');sync()}catch(e){msg(e.message,true)}}};

document.querySelectorAll('[data-switch]').forEach((b,i)=>b.onclick=()=>{selected=i;renderControls();sync()});
$('template').onclick=()=>{if(!draft)return;if(!confirm('Reemplazar los cuatro grupos locales por la plantilla ToneGrid CC80–83? No escribe en el pedal.'))return;draft=draft.tonegrid();msg('Plantilla aplicada localmente: CC 80–83, canal 1, 127/0.');renderControls();sync()};
$('copy-backup').onclick=()=>$('copy-file').click();
$('copy-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!draft||draft.id<10)return;await run(async()=>{if(f.size>100000)throw Error('Backup demasiado grande');const source=Preset.fromBackup(JSON.parse(await f.text()));if(!confirm('Copiar la configuración editable de '+source.name+' en el preset '+draft.id+'? Los campos reservados del destino se conservan; no se escribe todavía.'))return;draft=draft.copyEditableFrom(source);msg('Configuración copiada. Revisa y guarda explícitamente.')})};
$('reset').onclick=()=>{draft=new Preset(original.bytes);msg('Cambios locales descartados.');renderControls();sync()};
$('backup').onclick=()=>download(original,'original');$('export').onclick=()=>download(draft,'edited');
function applyReadback(result){
 if(!result)return;
 if(result.actual){original=result.actual;draft=new Preset(original.bytes);const row=list.find(p=>p.id===original.id);if(row)row.name=original.name}
 msg(result.status==='exact'||result.status==='normalized'?'Guardado verificado: '+result.reason+'.':result.status==='different'?'La lectura no coincide: '+result.reason+'. Conserva el respaldo; no repitas automáticamente.':result.reason,result.status==='pending'||result.status==='different');
}
async function verifyLast(){if(source!=='ble'||!transport?.connected)throw Error('Reconecta el mismo pedal primero');msg('Leyendo la escritura pendiente (sin enviar cambios)…');const service=new SafeSave(transport,journal);applyReadback(await service.verifyPending())}
$('verify').onclick=()=>run(verifyLast);
$('recovery').onclick=()=>{try{const r=journal.get(deviceKey);if(r)download(Preset.fromBackup(r.original),'pre-write-backup')}catch(e){msg(e.message,true)}};
$('save').onclick=()=>run(async()=>{
 if(source==='demo'){validateSave(original,draft);original=await transport.save(draft);const row=list.find(p=>p.id===original.id);if(row)row.name=original.name;draft=new Preset(original.bytes);msg('Preset guardado y releído en el SIMULADOR. El pedal físico no ha cambiado.');return}
 if(source!=='ble')throw Error('Conecta el pedal; no se escribe desde un archivo offline');
 const service=new SafeSave(transport,journal),before=original,expected=draft;
 msg('Verificando firmware, banco activo y snapshot fresco…');
 const result=await service.save(before,expected,{
  backup:async p=>download(p,'pre-write-backup'),
  confirm:report=>confirm('Guardar en QCT-4 físico: preset '+report.id+' / '+report.name+' ('+report.bytes+' bytes cambiados). Original respaldado localmente y descargado. Se enviará una sola vez; otros modos/tipos distintos de Momentary CC son experimentales. ¿Confirmas?'),
  progress:s=>msg(s)
 });
 applyReadback(result);
});
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!canDiscard())return;await run(async()=>{if(f.size>100000)throw Error('Backup demasiado grande');const p=Preset.fromBackup(JSON.parse(await f.text()));transport?.disconnect();transport=null;source='offline';bank=p.id<10?'factory':'user';deviceKey=null;identity=null;list=[{id:p.id,name:p.name}];active=null;original=p;draft=new Preset(p.bytes);selected=0;status('','Offline','Backup local · sin conexión');msg('Backup cargado localmente.')})};
const capture=new MidiCapture();
function syncCapture(){
 $('capture-event').disabled=!midiInput;
 $('capture-event').textContent=capture.armed?'Esperando próximo MIDI válido…':'Capturar siguiente MIDI';
 $('map-event').value=capture.event||mappedEvent()||'';updateMapButton();
}
function detachMidi(){if(midiInput)midiInput.onmidimessage=null;midiInput=null;capture.select(null);syncCapture()}
function updatePorts(){
 const sel=$('midi-ports'),prior=sel.value;sel.replaceChildren(el('option',{value:'',text:'Seleccionar entrada'}));
 for(const p of midiAccess.inputs.values())if(p.state==='connected')sel.append(el('option',{value:p.id,text:p.name||'Entrada MIDI'}));
 const current=midiAccess.inputs.get(prior);
 if(current&&current===midiInput&&current.state==='connected')sel.value=prior;
 else{detachMidi();sel.value=''}
 sel.disabled=false;
}
$('midi-enable').onclick=async()=>{if(!navigator.requestMIDIAccess){msg('Web MIDI no está disponible en este navegador.',true);return}try{midiAccess=await navigator.requestMIDIAccess({sysex:false});midiAccess.onstatechange=updatePorts;updatePorts();msg('Acceso MIDI concedido. Selecciona una entrada.')}catch(e){msg('No se pudo acceder a MIDI: '+e.message,true)}};
$('midi-ports').onchange=()=>{
 detachMidi();const port=midiAccess?.inputs.get($('midi-ports').value);
 if(!port||port.state!=='connected')return;
 midiInput=port;capture.select(port);syncCapture();
 port.onmidimessage=e=>{
  if(midiInput!==port||port.state!=='connected')return;
  const event=describeMidi(e.data),host=$('midi-log'),first=host.querySelector('.muted');
  if(first)first.remove();
  if(capture.offer(port,event))syncCapture();
  host.append(el('div',{text:new Date().toLocaleTimeString()+' · '+event.label+' · '+event.hex}));
  while(host.children.length>120)host.firstElementChild.remove();host.scrollTop=host.scrollHeight;
 }
};
$('clear-log').onclick=()=>$('midi-log').replaceChildren(el('span',{class:'muted',text:'Esperando eventos MIDI reales…'}));
const mappingStore=new ToneGridMappings(storage);
let maps=[],mappingError=false,editingBank=null;
function mapMessage(text,error=false){$('map-message').textContent=text;$('map-message').classList.toggle('error',error)}
try{maps=mappingStore.read()}catch(e){mappingError=true;mapMessage('No se pudo leer el almacenamiento de asociaciones. No se modificará: '+e.message,true)}
function mappedEvent(){return maps.find(x=>x.bank===$('map-bank').valueAsNumber)?.event??null}
function updateMapButton(){
 const id=$('map-bank').valueAsNumber;
 $('map-add').disabled=mappingError||!Number.isInteger(id)||id<0||id>25||!$('map-tone').value.trim()||capture.armed;
 $('map-import').disabled=mappingError;
 $('map-export').disabled=mappingError;
}
function clearMapEditor(){editingBank=null;capture.clear();$('map-tone').value='';$('map-effects').value='';syncCapture()}
$('capture-event').onclick=()=>{capture.toggle();syncCapture();if(capture.armed)mapMessage('Pulsa el control físico o combinación que deseas observar. Solo CC, PC y notas válidos; el reloj MIDI no se captura.')};
$('map-tone').oninput=updateMapButton;
$('map-bank').oninput=()=>{
 if($('map-bank').valueAsNumber!==editingBank)editingBank=null;capture.clear();syncCapture()
};
$('map-add').onclick=()=>{
 if($('map-add').disabled)return;
 try{
  const bank=$('map-bank').valueAsNumber,tone=$('map-tone').value.trim(),effects=$('map-effects').value.trim(),prior=maps.find(m=>m.bank===bank);
  if(prior&&editingBank!==bank&&!confirm('El ID '+bank+' ya está asociado a '+prior.tone+'. ¿Actualizar esa asociación local?'))return;
  // Renaming a saved correspondence must not discard an existing captured event.
  maps=mappingStore.save({bank,tone,effects,event:capture.event||prior?.event||null});
  clearMapEditor();renderMaps();mapMessage('Asociación local guardada. No se ha modificado el pedal.')
 }catch(e){mapMessage(e.message,true)}
};
function renderMaps(){
 const host=$('map-list');host.replaceChildren();
 if(!maps.length){host.append(el('p',{class:'small muted',text:'Sin asociaciones. No se presupone que los números de banco coincidan.'}));return}
 for(const m of maps){
  const actions=el('div',{class:'map-actions'},[
   el('button',{text:'Editar',onclick:()=>{editingBank=m.bank;$('map-bank').value=String(m.bank);$('map-tone').value=m.tone;$('map-effects').value=m.effects;capture.clear();syncCapture();mapMessage('Editando ID interno '+m.bank+'. Puedes conservar o capturar su evento.')}}),
   el('button',{text:'Eliminar',onclick:()=>{try{maps=mappingStore.remove(m.bank);if(editingBank===m.bank)clearMapEditor();renderMaps()}catch(e){mapMessage(e.message,true)}}})
  ]);
  host.append(el('div',{class:'map-row'},[el('b',{text:'ID '+m.bank}),el('span',{text:m.tone}),el('span',{class:'map-effects',text:m.effects}),el(m.event?'code':'span',{class:m.event?'':'map-draft',text:m.event||'Evento MIDI no verificado'}),actions]));
 }
}
$('map-export').onclick=()=>{try{const url=URL.createObjectURL(new Blob([JSON.stringify(exportMappings(mappingStore.read()),null,2)],{type:'application/json'})),a=el('a',{href:url,download:'qct4-tonegrid-mappings.json'});a.click();setTimeout(()=>URL.revokeObjectURL(url),2000)}catch(e){mapMessage(e.message,true)}};
$('map-import').onclick=()=>$('map-file').click();
$('map-file').onchange=async e=>{
 const f=e.target.files[0];e.target.value='';if(!f)return;
 try{
  if(f.size>100000)throw Error('Archivo de asociaciones demasiado grande');
  const file=JSON.parse(await f.text()),plan=mappingStore.preview(file);
  const conflicts=plan.conflicts.map(c=>'ID '+c.entry.bank+' / '+c.entry.tone+' → '+c.reason+' (conservado ID '+c.existing.bank+' / '+c.existing.tone+')');
  const summary=plan.added.length+' nuevas · '+plan.identical.length+' idénticas · '+plan.conflicts.length+' conflictos.';
  const preview=summary+(conflicts.length?'\n'+conflicts.join('\n'):'');
  if(!plan.added.length){mapMessage(preview+' No se ha cambiado nada.',plan.conflicts.length>0);return}
  if(!confirm(preview+'\nImportar solo las nuevas asociaciones; las existentes se conservan. ¿Continuar?'))return;
  maps=mappingStore.import(file,plan);clearMapEditor();renderMaps();mapMessage(preview+' Importación completada.');
 }catch(e){mapMessage(e.message,true)}
};
renderMaps();updateMapButton();
$('support').textContent=navigator.bluetooth?'Web Bluetooth disponible · El navegador solicitará permiso.':'Este navegador no ofrece Web Bluetooth. Simulación y edición offline disponibles.';
renderControls();sync();

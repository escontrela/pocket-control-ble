import {BleTransport,DemoTransport} from './transport.js';
import {Preset,MIDI_TYPES} from './preset.js';
const $=id=>document.getElementById(id);
let transport=null,source='none',list=[],active=null,original=null,draft=null,selected=0,busy=false,midiAccess=null,midiInput=null;
const buttons=['connect','demo','refresh','disconnect','template','reset','backup','export','save','import'];
function msg(s,err=false){$('message').textContent=s;$('message').classList.toggle('error',err)}
function status(kind,label,detail=''){$('status-dot').className='dot '+kind;$('status').textContent=label;$('identity').textContent=detail}
const changed=()=>Boolean(original&&draft&&!draft.same(original));
function sync(){
 const ready=!!draft,connected=!!transport?.connected;
 for(const id of buttons)$(id).disabled=busy;
 $('connect').disabled=busy||!navigator.bluetooth||connected;
 $('demo').disabled=busy||connected;
 $('refresh').disabled=busy||!connected;$('disconnect').disabled=busy||!connected;
 for(const id of ['template','backup','export'])$(id).disabled=busy||!ready;
 $('reset').disabled=busy||!changed();
 $('save').disabled=busy||source!=='demo'||!changed();
 $('save').textContent=source==='demo'?'Guardar simulación':'Guardado físico pendiente';
 $('dirty').textContent=ready?(changed()?draft.diff(original)+(draft.diff(original)===1?' byte editado':' bytes editados'):'Sin cambios'):'Sin datos';
 $('dirty').classList.toggle('changed',changed());
 $('preset-title').textContent=ready?String(draft.id).padStart(2,'0')+' / '+draft.name:'Sin preset';
 $('device-screen').textContent=ready?String(draft.id).padStart(2,'0'):'--';
 const sw=ready?draft.switches():null;
 document.querySelectorAll('[data-switch]').forEach((b,i)=>{b.disabled=busy||!ready;b.classList.toggle('selected',ready&&i===selected);b.setAttribute('aria-pressed',String(ready&&i===selected));const g=sw?.[i].groups[0][0];b.querySelector('small').textContent=g?(MIDI_TYPES[g.status]??'MIDI')+' '+g.number:'—'});
 renderList();
}
function renderList(){
 const host=$('presets');host.replaceChildren();$('count').textContent=list.length+' / 16';
 if(!list.length){const p=document.createElement('p');p.className='muted small';p.textContent='A la espera de conexión.';host.append(p);return}
 for(const p of list){const b=document.createElement('button');b.className='preset'+(draft?.id===p.id?' active':'');b.disabled=busy||!transport?.connected;b.dataset.preset=String(p.id);
  for(const [text,cls] of [[String(p.id).padStart(2,'0'),'number'],[p.name,'pname'],[active===p.id?'ACTIVO':'','active-label']]){const e=document.createElement('span');e.className=cls;e.textContent=text;b.append(e)}
  b.onclick=()=>load(p.id);host.append(b)}
}
function canDiscard(){return !changed()||confirm('Hay cambios locales sin guardar. ¿Descartarlos?')}
async function run(fn){if(busy)return;busy=true;sync();try{await fn()}catch(e){msg(e.message||String(e),true)}finally{busy=false;renderControls();sync()}}
async function connect(demo){if(!canDiscard())return;await run(async()=>{
 transport=demo?new DemoTransport():new BleTransport(()=>{source='offline';transport=null;status('','Desconectado','Edición local conservada');msg('Se perdió la conexión. Los datos leídos permanecen en esta sesión; no se ha escrito nada.');sync()});
 try{msg(demo?'Abriendo simulador…':'Selecciona Pocket Control BLE en el diálogo de Chrome.');await transport.connect();source=demo?'demo':'ble';
 const id=await transport.identity();status(demo?'demo':'live',demo?'SIMULACIÓN':'Conectado',id.name+' · '+id.hardware+' / '+id.firmware);await readLibrary();
 }catch(e){transport?.disconnect();transport=null;source='offline';status('','Desconectado');throw e}
})}
async function readLibrary(){msg('Leyendo presets de usuario y preset activo…');list=await transport.list();active=await transport.current();const id=list.some(p=>p.id===active)?active:list[0]?.id;if(id!==undefined){original=await transport.read(id);draft=new Preset(original.bytes);selected=0}msg(source==='demo'?'Simulación iniciada: no existe conexión física.':'Lectura BLE completada. Puedes editar y exportar localmente.')}
async function load(id){if(!canDiscard())return;await run(async()=>{msg('Leyendo preset '+id+'…');original=await transport.read(id);draft=new Preset(original.bytes);selected=0;msg('Preset '+id+' cargado. No se modificó el banco activo.')})}
function el(tag,props={},children=[]){const x=document.createElement(tag);for(const [k,v] of Object.entries(props)){if(k==='text')x.textContent=v;else if(k==='class')x.className=v;else if(k.startsWith('on'))x.addEventListener(k.slice(2),v);else x[k]=v}for(const c of children)x.append(c);return x}
function label(t,control){return el('label',{},[document.createTextNode(t),control])}
function select(items,value,handler){const s=el('select',{disabled:busy,onchange:e=>handler(+e.target.value)});for(const [v,t] of items)s.add(el('option',{value:String(v),text:t}));s.value=String(value);return s}
function number(v,min,max,handler){return el('input',{type:'number',min,max,step:1,value:v,disabled:busy,onchange:e=>{const n=e.target.valueAsNumber;if(Number.isInteger(n)&&n>=min&&n<=max)handler(n);else{e.target.value=v;msg('Valor fuera de rango ('+min+'–'+max+')',true)}}})}
function update(fn){try{const s=draft.switches()[selected];fn(s);draft=draft.edit(selected,s);msg('Cambios locales. Exporta o guarda en simulación.');renderControls();sync()}catch(e){msg(e.message,true);renderControls()}}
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
  }
  block.append(el('button',{text:'+ Mensaje',disabled:busy||s.groups[g].length>=16,onclick:()=>update(d=>{d.interval=Math.max(2,d.interval);const slot=Array.from({length:16},(_,i)=>i).find(i=>!d.groups[g].some(x=>x.slot===i));d.groups[g].push({slot,channel:1,status:176,number:80+selected,value:g?0:127})})}));groups.append(block)
 }
 host.append(groups);
}
function download(p,suffix){const blob=new Blob([JSON.stringify(p.toBackup(),null,2)],{type:'application/json'}),url=URL.createObjectURL(blob),a=el('a',{href:url,download:'qct4-preset-'+p.id+'-'+suffix+'.json'});document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),2000)}
$('connect').onclick=()=>connect(false);$('demo').onclick=()=>connect(true);
$('disconnect').onclick=()=>{transport?.disconnect();transport=null;source='offline';status('','Desconectado','Edición local conservada');msg('Desconectado. Los datos quedan en esta sesión.');sync()};
$('refresh').onclick=()=>{if(canDiscard())run(readLibrary)};
document.querySelectorAll('[data-switch]').forEach((b,i)=>b.onclick=()=>{selected=i;renderControls();sync()});
$('template').onclick=()=>{if(!draft)return;if(!confirm('Reemplazar los cuatro grupos locales por la plantilla ToneGrid CC80–83? No escribe en el pedal.'))return;draft=draft.tonegrid();msg('Plantilla aplicada localmente: CC 80–83, canal 1, 127/0.');renderControls();sync()};
$('reset').onclick=()=>{draft=new Preset(original.bytes);msg('Cambios locales descartados.');renderControls();sync()};
$('backup').onclick=()=>download(original,'original');$('export').onclick=()=>download(draft,'edited');
$('save').onclick=()=>run(async()=>{if(source!=='demo')throw Error('Guardado real aún no habilitado');original=await transport.save(draft);draft=new Preset(original.bytes);msg('Preset guardado y releído en el SIMULADOR. El pedal físico no ha cambiado.')});
$('import').onclick=()=>$('import-file').click();
$('import-file').onchange=async e=>{const f=e.target.files[0];e.target.value='';if(!f||!canDiscard())return;await run(async()=>{if(f.size>100000)throw Error('Backup demasiado grande');const p=Preset.fromBackup(JSON.parse(await f.text()));transport?.disconnect();transport=null;source='offline';list=[{id:p.id,name:p.name}];active=null;original=p;draft=new Preset(p.bytes);selected=0;status('','Offline','Backup local · sin conexión');msg('Backup cargado localmente.')})};
function detachMidi(){if(midiInput)midiInput.onmidimessage=null;midiInput=null}
function updatePorts(){const sel=$('midi-ports'),prior=sel.value;sel.replaceChildren(el('option',{value:'',text:'Seleccionar entrada'}));for(const p of midiAccess.inputs.values())if(p.state==='connected')sel.append(el('option',{value:p.id,text:p.name||'Entrada MIDI'}));if([...sel.options].some(o=>o.value===prior))sel.value=prior;else detachMidi();sel.disabled=false}
$('midi-enable').onclick=async()=>{if(!navigator.requestMIDIAccess){msg('Web MIDI no está disponible en este navegador.',true);return}try{midiAccess=await navigator.requestMIDIAccess({sysex:false});midiAccess.onstatechange=updatePorts;updatePorts();msg('Acceso MIDI concedido. Selecciona una entrada.')}catch(e){msg('No se pudo acceder a MIDI: '+e.message,true)}};
$('midi-ports').onchange=()=>{detachMidi();midiInput=midiAccess?.inputs.get($('midi-ports').value);if(!midiInput)return;midiInput.onmidimessage=e=>{const b=e.data,host=$('midi-log'),type=b[0]&240,channel=(b[0]&15)+1;const first=host.querySelector('.muted');if(first)first.remove();host.append(el('div',{text:new Date().toLocaleTimeString()+' · '+(MIDI_TYPES[type]||'MIDI')+' · Ch '+channel+' · '+Array.from(b).map(x=>x.toString(16).padStart(2,'0')).join(' ').toUpperCase()+(type===176?'   CC '+b[1]+' = '+b[2]:'')}));while(host.children.length>120)host.firstElementChild.remove();host.scrollTop=host.scrollHeight}};
$('clear-log').onclick=()=>$('midi-log').replaceChildren(el('span',{class:'muted',text:'Esperando eventos MIDI reales…'}));
$('support').textContent=navigator.bluetooth?'Web Bluetooth disponible · El navegador solicitará permiso.':'Este navegador no ofrece Web Bluetooth. Simulación y edición offline disponibles.';
renderControls();sync();

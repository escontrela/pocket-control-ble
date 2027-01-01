import {Preset,MIDI_TYPES} from './preset.js';
import {equal} from './codec.js';

const USER_MIN=10,USER_MAX=25;
export const supportedIdentity=id=>id?.name==='Pocket Control BLE'&&id.hardware==='V02'&&id.firmware==='V1.0.9';
const inRange=(x,min,max)=>Number.isInteger(x)&&x>=min&&x<=max;

export function validateSave(original,draft){
 if(!(original instanceof Preset)||!(draft instanceof Preset)||original.id!==draft.id||!inRange(draft.id,USER_MIN,USER_MAX))throw Error('Solo se permite editar el mismo preset de usuario (10–25)');
 if(original.same(draft))throw Error('No hay cambios que guardar');
 const o=original.bytes,d=draft.bytes;
 if(!equal(o.slice(0,8),d.slice(0,8))||!equal(o.slice(32,34),d.slice(32,34))||!equal(o.slice(1082),d.slice(1082)))throw Error('La edición alteró campos reservados, identidad o EXP');
 if(!draft.name.trim())throw Error('Nombre de preset vacío');
 for(const [i,s] of draft.switches().entries()){
  const start=34+i*262;
  // Preserve opaque, untouched blocks regardless of mode (they are never
  // synthesized); reject unknown or inconsistent edits to a block.
  if(equal(o.slice(start,start+262),d.slice(start,start+262)))continue;
  if(!inRange(s.mode,0,4)||!inRange(s.interval,2,400))throw Error('Modo o intervalo no compatible en '+s.button);
  const [a,b]=s.groups;
  if(a.length+b.length>16||s.counts[0]!==a.length||s.counts[1]!==b.length||a.some((c,j)=>c.slot!==j)||b.some((c,j)=>c.slot!==j))throw Error('Máximo de 16 mensajes activos por pulsador y contadores coherentes: '+s.button);
  if(s.mode===0&&(a.length+b.length))throw Error('Empty no admite mensajes activos en '+s.button);
  if(s.mode!==0&&!a.length)throw Error('Configura el grupo A de '+s.button);
  if([1,4].includes(s.mode)&&b.length)throw Error('Single/Hold solo usa el grupo A de '+s.button);
  if([2,3].includes(s.mode)&&!b.length)throw Error('Toggle/Momentary requiere ambos grupos en '+s.button);
  for(const c of [...a,...b]){
   if(!inRange(c.channel,1,16)||!(c.status in MIDI_TYPES)||!inRange(c.number,0,127)||!inRange(c.value,0,127))throw Error('Mensaje no compatible en '+s.button);
   // CC120–127 are MIDI channel mode messages, not ordinary effect toggles.
   if(c.status===176&&c.number>=120)throw Error('CC120–127 reservados a modos de canal');
  }
 }
 return {id:draft.id,name:draft.name,bytes:original.diff(draft)};
}

export function compareReadback(expected,actual){
 if(expected.id!==actual.id)return {status:'different',reason:'El índice leído no coincide'};
 if(expected.same(actual))return {status:'exact',reason:'1.600 bytes idénticos'};
 const wanted=expected.bytes,got=actual.bytes,allowed=new Set();
 // ONLY the per-CC normalization observed on V02/1.0.9 in the real capture.
 for(const start of [34,296,558,820])for(let n=0;n<32;n++){
  const i=start+6+n*8;
  if(wanted[i]<16&&wanted[i+1]===176&&wanted[i+6]===1&&wanted[i+7]===0&&got[i+6]===0&&got[i+7]===7){allowed.add(i+6);allowed.add(i+7)}
 }
 const diffs=[];for(let i=0;i<1600;i++)if(wanted[i]!==got[i])diffs.push(i);
 if(diffs.length&&diffs.every(i=>allowed.has(i)))return {status:'normalized',reason:'Coincidencia salvo normalización CC documentada',diffs};
 return {status:'different',reason:'Cambios no reconocidos: '+diffs.length+' bytes',diffs};
}

// New CC slots use the outgoing suffix observed in the successful Python
 // experiment. The firmware's persisted suffix is the canonical editor value.
export function outgoingPreset(original,draft){
 const before=original.bytes,out=draft.bytes;
 for(const start of [34,296,558,820])for(let n=0;n<32;n++){
  const i=start+6+n*8;
  if(before[i]===255&&out[i]<16&&out[i+1]===176&&out[i+6]===0&&out[i+7]===7){out[i+6]=1;out[i+7]=0}
 }
 return new Preset(out);
}

export class SaveJournal {
 constructor(storage){this.storage=storage}
 key(deviceKey){if(!deviceKey)throw Error('Identidad local de dispositivo no disponible');return 'qct4-save-v1:'+deviceKey}
 get(deviceKey){const s=this.storage.getItem(this.key(deviceKey));if(s===null)return null;const p=JSON.parse(s);if(p.format!=='qct4-save-journal-v1')throw Error('Journal de guardado no reconocido');Preset.fromBackup(p.original);Preset.fromBackup(p.expected);return p}
 put(deviceKey,record){const text=JSON.stringify(record),key=this.key(deviceKey);this.storage.setItem(key,text);if(this.storage.getItem(key)!==text)throw Error('No se pudo verificar el backup local')}
 begin(deviceKey,original,expected){const previous=this.get(deviceKey);if(previous&&previous.status==='pending')throw Error('Hay una escritura pendiente de verificar. No se puede repetir.');
  const record={format:'qct4-save-journal-v1',status:'pending',createdAt:new Date().toISOString(),original:original.toBackup(),expected:expected.toBackup()};this.put(deviceKey,record);return record;
 }
 resolve(deviceKey,result,readback){const r=this.get(deviceKey);if(!r||r.status!=='pending')throw Error('No hay escritura pendiente');this.put(deviceKey,{...r,status:result.status,reason:result.reason,readback:readback.toBackup()})}
 // Called only if preflight confirms no send attempt occurred, or user cancels.
 cancel(deviceKey){const r=this.get(deviceKey);if(r?.status==='pending')this.put(deviceKey,{...r,status:'cancelled'})}
}
// Losing BLE is not evidence that an in-flight write did not happen.
export function disconnectNotice(journal,deviceKey){
 try{
  if(deviceKey&&journal.get(deviceKey)?.status==='pending')return {text:'Conexión BLE perdida. Resultado de escritura desconocido: reconecta el mismo pedal y verifica por lectura; no repitas el envío.',error:true};
 }catch{return {text:'Conexión BLE perdida. No se pudo comprobar el respaldo local; reconecta y verifica antes de guardar.',error:true}}
 return {text:'Se perdió la conexión. Los datos leídos permanecen en esta sesión.',error:false};
}
export class SafeSave {
 constructor(transport,journal){this.transport=transport;this.journal=journal}
 async preflight(original,draft){
  const report=validateSave(original,draft),key=this.transport.deviceKey;
  if(!key||!this.transport.connected)throw Error('No hay conexión física');
  if(this.journal.get(key)?.status==='pending')throw Error('Primero verifica la escritura pendiente anterior; no se reintentará automáticamente');
  if(!supportedIdentity(await this.transport.identity()))throw Error('Escritura solo probada en Pocket Control BLE V02 / V1.0.9');
  if(await this.transport.current()!==draft.id)throw Error('Activa físicamente el preset '+draft.id+' antes de guardar. No se ha escrito nada.');
  const fresh=await this.transport.read(draft.id);
  if(!fresh.same(original))throw Error('El preset cambió desde la lectura inicial. Actualiza y vuelve a editar.');
  return report;
 }
 async save(original,draft,{confirm,backup,progress=()=>{}}){
  const key=this.transport.deviceKey;const report=await this.preflight(original,draft);
  // Persist original+proposed locally BEFORE asking to send: any quota/security
  // exception prevents all mutations. Backup callback exports a copy to disk.
  this.journal.begin(key,original,draft);
  let approved=false;
  try{await backup(original);approved=await confirm(report)}catch(e){this.journal.cancel(key);throw e}
  if(!approved){this.journal.cancel(key);return {status:'cancelled',reason:'Guardado cancelado; no se envió nada'}}
  // Confirmation may take time: verify the same device, bank and unchanged
  // snapshot immediately before the only transmission attempt.
  try{
   if(this.transport.deviceKey!==key||!supportedIdentity(await this.transport.identity())||await this.transport.current()!==draft.id||!(await this.transport.read(draft.id)).same(original))throw Error('El dispositivo o preset cambió durante la confirmación');
  }catch(e){this.journal.cancel(key);throw e}
  try{
   progress('Enviando un único preset de usuario…');
   await this.transport.writePreset(outgoingPreset(original,draft));
   progress('Verificando lectura posterior…');
   return await this.verifyPending();
  }catch(e){return {status:'pending',reason:'Resultado no confirmado: '+(e.message||e)+'. Reconecta y verifica; no repitas el envío.'}}
 }
 async verifyPending(){
  const key=this.transport.deviceKey,record=this.journal.get(key);
  if(!record||record.status!=='pending')return null;
  if(!supportedIdentity(await this.transport.identity()))throw Error('Identidad distinta; no se verifica esta escritura');
  const expected=Preset.fromBackup(record.expected),actual=await this.transport.read(expected.id),result=compareReadback(expected,actual);
  this.journal.resolve(key,result,actual);
  return {...result,actual};
 }
}

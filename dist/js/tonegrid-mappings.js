import {describeMidi} from './midi-monitor.js';

export const STORAGE_KEY='qct4-tonegrid-mapping-v1';
const V1='qct4-tonegrid-mapping-v1', V2='qct4-tonegrid-mapping-v2';
const fail=message=>{throw new Error(message)};
function cleanText(value,max,label,required=false){
 if(typeof value!=='string')fail(label+' no válido');
 const text=value.trim();
 if((required&&!text)||text.length>max||/[\u0000-\u001f\u007f]/.test(text))fail(label+' no válido');
 return text;
}
function canonicalEvent(event){
 if(event===null||event==='')return null;
 if(typeof event!=='string'||!/^[0-9a-f]{2}( [0-9a-f]{2}){1,2}$/i.test(event))fail('Evento MIDI no válido');
 const described=describeMidi(event.split(' ').map(b=>parseInt(b,16)));
 if(!described.capturable)fail('Evento MIDI no válido');
 return described.hex;
}
// An ID is the controller's internal preset identifier, not a ToneGrid bank number.
export function mapping(entry){
 if(!entry||typeof entry!=='object'||Array.isArray(entry)||!Number.isInteger(entry.bank)||entry.bank<0||entry.bank>25)fail('ID interno de preset no válido (0–25)');
 return {bank:entry.bank,tone:cleanText(entry.tone,80,'Nombre del sonido',true),effects:cleanText(entry.effects??'',240,'Cadena de efectos'),event:canonicalEvent(entry.event)};
}
function checked(entries){
 if(!Array.isArray(entries)||entries.length>26)fail('Lista de asociaciones no válida');
 const maps=entries.map(mapping),ids=new Set(),events=new Set();
 for(const m of maps){
  if(ids.has(m.bank))fail('ID de preset duplicado: '+m.bank);
  if(m.event&&events.has(m.event))fail('Evento MIDI duplicado: '+m.event);
  ids.add(m.bank);if(m.event)events.add(m.event);
 }
 return maps.sort((a,b)=>a.bank-b.bank);
}
export function parseMappingFile(value){
 if(!value||![V1,V2].includes(value.format))fail('Archivo de asociaciones ToneGrid no reconocido');
 return checked(value.maps);
}
export function exportMappings(entries){return {format:V2,maps:checked(entries)}}
const equal=(a,b)=>a.bank===b.bank&&a.tone===b.tone&&a.effects===b.effects&&a.event===b.event;
export function planMappingImport(existing,incoming){
 const current=checked(existing),candidate=checked(incoming),added=[],identical=[],conflicts=[];
 for(const m of candidate){
  const prior=current.find(x=>x.bank===m.bank);
  if(prior){
   if(equal(prior,m))identical.push(m);
   else conflicts.push({entry:m,existing:prior,reason:'ID de preset ya asociado'});
   continue;
  }
  const owner=m.event&&current.find(x=>x.event===m.event);
  if(owner){conflicts.push({entry:m,existing:owner,reason:'Evento MIDI ya asociado'});continue}
  added.push(m);
 }
 return {added,identical,conflicts,maps:checked([...current,...added])};
}
export class ToneGridMappings{
 #storage;
 constructor(storage){this.#storage=storage}
 read(){
  const raw=this.#storage.getItem(STORAGE_KEY);
  return raw===null?[]:checked(JSON.parse(raw));
 }
 #write(next){this.#storage.setItem(STORAGE_KEY,JSON.stringify(checked(next)));return this.read()}
 save(entry){
  const m=mapping(entry),current=this.read();
  return this.#write([...current.filter(x=>x.bank!==m.bank),m]);
 }
 remove(bank){return this.#write(this.read().filter(x=>x.bank!==bank))}
 preview(file){return planMappingImport(this.read(),parseMappingFile(file))}
 import(file,expected){
  const plan=this.preview(file);
  // Re-evaluate the preview against current local data before applying it.
  if(JSON.stringify(plan)!==JSON.stringify(expected))fail('Las asociaciones han cambiado. Revisa la importación de nuevo.');
  return plan.added.length?this.#write(plan.maps):this.read();
 }
}

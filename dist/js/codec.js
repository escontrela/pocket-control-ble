// QCT-4 V02 / 1.0.9: independent byte codec, no Web Bluetooth dependency.
export const QUERY=Object.freeze({DEVICE_INFO:[0,3],FACTORY_PRESETS:[3,31],USER_PRESETS:[3,32],CURRENT_PRESET:[3,33],PRESET_DETAILS:[3,2]});
export const ACK=Uint8Array.of(0x7f,0,0,0,0,0,0,0);
export const hex=b=>Array.from(b,v=>v.toString(16).padStart(2,'0')).join(' ');
export const fromHex=s=>{if(typeof s!=='string'||! /^(?:[0-9a-f]{2}\s*)+$/i.test(s.trim()))throw Error('Hexadecimal inválido');return Uint8Array.from(s.trim().match(/[0-9a-f]{2}/gi),x=>parseInt(x,16));};
export const equal=(a,b)=>a.length===b.length&&a.every((x,i)=>x===b[i]);
export const crc8=bytes=>{let c=0;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=((c<<1)^((c&128)?0x31:0))&255;}return c};
const u14=n=>{if(!Number.isInteger(n)||n<0||n>=16384)throw Error('u14 inválido');return [n&127,n>>7]};
const r14=(a,o)=>{if(a[o]>127||a[o+1]>127)throw Error('u14 inválido');return a[o]+128*a[o+1]};
const le16=(a,o)=>a[o]+256*a[o+1];
export function queryFrame(name,index){
 if(!(name in QUERY))throw Error('Consulta desconocida');
 if(name==='PRESET_DETAILS'?!Number.isInteger(index)||index<0||index>65535:index!==undefined)throw Error('Índice inválido');
 const [major,minor]=QUERY[name],body=Uint8Array.of(3,major,...u14(minor),...(index===undefined?[]:[index&255,index>>8]));
 const payload=Uint8Array.of(1,crc8(body),body.length&255,body.length>>8,...body);
 const frame=Uint8Array.of(...u14(payload.length),0,0,0,0,...payload);
 return Uint8Array.of(0xfe,crc8(frame)&127,...frame);
}
export class Reassembler {
 #parts=new Map();
 offer(raw){
  if(raw.length<9||raw[0]!==0x7f||(crc8(raw.slice(2))&127)!==raw[1])throw Error('Trama/CRC exterior inválido');
  const total=r14(raw,2),offset=r14(raw,4),data=raw.slice(8);
  if(total<8||total>4096||data.length>120||offset+data.length>total)throw Error('Longitud de fragmento inválida');
  const key=raw[6]+':'+total;
  if(!this.#parts.has(key))this.#parts.set(key,new Map());
  const parts=this.#parts.get(key);
  if(parts.has(offset)&&!equal(parts.get(offset),data))throw Error('Fragmentos incompatibles');
  parts.set(offset,data);
  let p=0;const out=new Uint8Array(total);
  for(const [start,chunk] of [...parts.entries()].sort((a,b)=>a[0]-b[0])){
   if(start<p)throw Error('Fragmentos solapados');if(start!==p)return null;
   out.set(chunk,start);p+=chunk.length;
  }
  if(p!==total)return null;
  this.#parts.delete(key);
  if(out[0]!==1||le16(out,2)!==total-4||crc8(out.slice(4))!==out[1])throw Error('CRC interior/longitud inválido');
  return {type:out[4],major:out[5],minor:r14(out,6),data:out.slice(8)};
 }
}
// Track ACK epochs; accept only identical fresh responses to the requested command.
export class QueryCollector {
 constructor(name,index){this.key=QUERY[name];this.index=index;this.acked=false;this.decoder=new Reassembler();this.result=null;this.error=null}
 offer(raw){
  try{
   if(equal(raw,ACK)){this.acked=true;this.decoder=new Reassembler();return}
   const r=this.decoder.offer(raw);if(!r||!this.acked||r.type!==11||r.major!==this.key[0]||r.minor!==this.key[1])return;
   if(this.index!==undefined&&(r.data.length!==1600||le16(r.data,4)!==this.index))return;
   if(this.result&&!equal(this.result,r.data))throw Error('Respuestas frescas incompatibles');
   this.result=r.data;
  }catch(e){this.error=e;throw e}
 }
 finish(){if(this.error)throw this.error;if(!this.acked||!this.result)throw Error('Sin respuesta válida posterior al ACK');return this.result.slice()}
}
const decoder=new TextDecoder();
export const nameOf=b=>decoder.decode(b.slice(0,b.indexOf(0)<0?b.length:b.indexOf(0)));
export function deviceInfo(b){if(b.length!==64)throw Error('Identidad inesperada');return {name:nameOf(b.slice(0,32)),hardware:nameOf(b.slice(32,48)),firmware:nameOf(b.slice(48,64))}}
export function userList(b){if(b.length!==384)throw Error('Índice de usuario inesperado');return Array.from({length:16},(_,i)=>({id:10+i,name:nameOf(b.slice(i*24,i*24+24))||'Sin nombre'}))}

// Single configuration opcode, only for complete user snapshots. No firmware,
// reset, arbitrary opcode or raw transmit API exposed.
export function presetWriteFrames(raw){
 if(!(raw instanceof Uint8Array)||raw.length!==1600||le16(raw,4)<10||le16(raw,4)>25)throw Error('Solo presets de usuario completos');
 const body=Uint8Array.of(0,3,2,0,...raw),payload=Uint8Array.of(1,crc8(body),body.length&255,body.length>>8,...body),frames=[];
 for(let offset=0;offset<payload.length;offset+=120){
  const frame=Uint8Array.of(...u14(payload.length),...u14(offset),0,offset/120,...payload.slice(offset,offset+120));
  frames.push(Uint8Array.of(0xfe,crc8(frame)&127,...frame));
 }
 return frames;
}
export function factoryList(b){if(b.length!==240)throw Error('Formato de índice de fábrica no reconocido; no se modificó ningún preset');return Array.from({length:10},(_,i)=>({id:i,name:nameOf(b.slice(i*24,i*24+24))||'Factory preset '+i}))}

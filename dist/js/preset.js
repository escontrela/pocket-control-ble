import {equal,nameOf,hex,fromHex} from './codec.js';
const OFF=[34,296,558,820], MODES=['Empty','Single','Toggle','Momentary','Hold'];
const int=(n,min,max)=>Number.isInteger(n)&&n>=min&&n<=max;
export class Preset {
 #raw;
 constructor(raw){if(!(raw instanceof Uint8Array)||raw.length!==1600)throw Error('Se requieren exactamente 1.600 bytes');this.#raw=raw.slice()}
 get bytes(){return this.#raw.slice()}
 get id(){return this.#raw[4]+256*this.#raw[5]}
 get name(){return nameOf(this.#raw.slice(8,32))}
 rename(name){const value=String(name).trim(),b=new TextEncoder().encode(value);if(!value||value.includes('\0')||b.length>24)throw Error('Nombre: de 1 a 24 bytes UTF-8');const raw=this.bytes;raw.fill(0,8,32);raw.set(b,8);return new Preset(raw)}

 same(other){return equal(this.#raw,other.#raw)}
 switches(){return OFF.map((o,i)=>{
  const mode=this.#raw[o]+256*this.#raw[o+1];
  return {button:'ABCD'[i],mode,modeName:MODES[mode]??'Desconocido',interval:this.#raw[o+2]+256*this.#raw[o+3],counts:[this.#raw[o+4],this.#raw[o+5]],groups:[0,1].map(g=>Array.from({length:16},(_,n)=>{const p=o+6+128*g+8*n,r=this.#raw.slice(p,p+8);return {slot:n,channel:r[0]+1,status:r[1],number:r[2],value:r[3],raw:r}}).filter(c=>c.raw[0]!==255))};
 })}
 // Edición local: los campos opacos existentes no se tocan. Nuevos CC emplean
 // el registro efectivamente leído tras la escritura y la validación ToneGrid.
 edit(i,settings){
  if(!int(i,0,3)||!int(settings.mode,0,4)||!int(settings.interval,2,400))throw Error('Modo o intervalo fuera de rango');
  if(!Array.isArray(settings.groups)||settings.groups.length!==2)throw Error('Dos grupos requeridos');
  const raw=this.bytes,o=OFF[i], view=new DataView(raw.buffer);view.setUint16(o,settings.mode,true);view.setUint16(o+2,settings.interval,true);
  for(let g=0;g<2;g++){
   const group=settings.groups[g];if(group.length>16)throw Error('Máximo de 16 posiciones por grupo');
   raw[o+4+g]=group.length;const used=new Set();
   for(const cmd of group){if(!int(cmd.slot,0,15)||used.has(cmd.slot)||!int(cmd.channel,1,16)||![0xb0,0xc0,0x90,0x80].includes(cmd.status)||!int(cmd.number,0,127)||!int(cmd.value,0,127))throw Error('Mensaje MIDI inválido');used.add(cmd.slot)}
   // Compact active positions: counters correspond to a contiguous prefix.
   // Preserve the entire old command record while moving a command, not the
   // auxiliary bytes belonging to the former destination slot.
   const ordered=[...group].sort((a,b)=>a.slot-b.slot);
   for(let n=0;n<16;n++){const pos=o+6+128*g+n*8,cmd=ordered[n];
    if(!cmd){if(raw[pos]!==255)raw.set([255,0,0,0,0,0,0,0],pos);continue}
    const src=o+6+128*g+cmd.slot*8,was=this.#raw[src]!==255;
    const r=was?this.#raw.slice(src,src+8):Uint8Array.of(0,0xb0,0,0,0,0,0,7);
    r.set([cmd.channel-1,cmd.status,cmd.number,cmd.value]);raw.set(r,pos);
   }
  }
  return new Preset(raw)
 }
 copyEditableFrom(source){if(!(source instanceof Preset))throw Error('Backup inválido');let p=this;for(const [i,s] of source.switches().entries()){const copy={...s,interval:Math.min(400,Math.max(2,s.interval))};p=p.edit(i,copy)}return p}
 reorder(i,g,slot,direction){if(!int(i,0,3)||!int(g,0,1)||!int(slot,0,15)||![1,-1].includes(direction))throw Error('Orden inválido');const group=this.switches()[i].groups[g],n=group.findIndex(c=>c.slot===slot),neighbor=group[n+direction];if(n<0||!neighbor)return this;const raw=this.bytes,base=OFF[i]+6+g*128,a=base+slot*8,b=base+neighbor.slot*8,x=raw.slice(a,a+8),y=raw.slice(b,b+8);raw.set(y,a);raw.set(x,b);return new Preset(raw)}
 tonegrid(){let p=this;for(let i=0;i<4;i++){const c={slot:0,channel:1,status:0xb0,number:80+i};p=p.edit(i,{mode:3,interval:2,groups:[[{...c,value:127}],[{...c,value:0}]]})}return p}
 diff(other){return this.#raw.reduce((n,x,i)=>n+(x!==other.#raw[i]),0)}
 toBackup(){return {format:'qct4-studio-v1',id:this.id,name:this.name,hex:hex(this.#raw)}}
 static fromBackup(j){if(j.format!=='qct4-studio-v1')throw Error('Formato de backup no compatible');const p=new Preset(fromHex(j.hex));if(p.id!==j.id)throw Error('Identificador no coincide');return p}
 static empty(id=11,name='UserDefault'){const b=new Uint8Array(1600);b[4]=id&255;b[5]=id>>8;b.set(new TextEncoder().encode(name).slice(0,24),8);for(let o of [...OFF,1082])for(let n=0;n<32;n++)b[o+6+n*8]=255;return new Preset(b)}
}
export const MIDI_TYPES=Object.freeze({176:'CC',192:'PC',144:'Note On',128:'Note Off'});

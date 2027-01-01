import {MIDI_TYPES} from './preset.js';

const CHANNEL_TYPES={...MIDI_TYPES,160:'Poly Pressure',208:'Channel Pressure',224:'Pitch Bend'};
const SYSTEM_TYPES={240:'SysEx',241:'MTC Quarter Frame',242:'Song Position',243:'Song Select',246:'Tune Request',247:'End SysEx',248:'MIDI Clock',250:'Start',251:'Continue',252:'Stop',254:'Active Sensing',255:'System Reset'};

// Make system and malformed events visible, but never eligible for MIDI Learn.
export function describeMidi(data){
 const bytes=Array.from(data??[]),hex=bytes.map(b=>Number.isInteger(b)&&b>=0&&b<=255?b.toString(16).padStart(2,'0').toUpperCase():'??').join(' ');
 if(!bytes.length||bytes.some(b=>!Number.isInteger(b)||b<0||b>255)||bytes[0]<128)return {hex,label:'MIDI inválido',capturable:false};
 const status=bytes[0];
 if(status>=240)return {hex,label:SYSTEM_TYPES[status]??'Mensaje de sistema',capturable:false};
 const type=status&240,channel=(status&15)+1;
 const valid=bytes.length===([192,208].includes(type)?2:3)&&bytes.slice(1).every(b=>b<128);
 if(!valid)return {hex,label:'MIDI inválido',capturable:false};
 const capturable=Object.hasOwn(MIDI_TYPES,type)&&(type!==176||bytes[1]<120);
 return {hex,label:CHANNEL_TYPES[type]+' · Ch '+channel+(type===176?'   CC '+bytes[1]+' = '+bytes[2]:''),capturable};
}

// Only a valid event from the port that was armed may complete a capture.
export class MidiCapture {
 #port=null;#armed=false;#event='';
 get armed(){return this.#armed}
 get event(){return this.#event}
 select(port){if(port!==this.#port){this.#port=port;this.#armed=false;this.#event=''}}
 toggle(){if(!this.#port)return false;this.#armed=!this.#armed;if(this.#armed)this.#event='';return this.#armed}
 offer(port,description){if(port!==this.#port||!this.#armed||!description.capturable)return false;this.#armed=false;this.#event=description.hex;return true}
 clear(){this.#armed=false;this.#event=''}
}

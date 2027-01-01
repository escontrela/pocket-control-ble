import {queryFrame,QueryCollector,deviceInfo,userList,factoryList,presetWriteFrames} from './codec.js';
import {Preset} from './preset.js';
export const SERVICE='0000ae01-0000-1000-8000-00805f9b34fb',CHAR='0000af40-0000-1000-8000-00805f9b34fb';
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
export class BleTransport {
 #device;#characteristic;#busy=false;#onDisconnect;
 constructor(onDisconnect=()=>{}){this.#onDisconnect=onDisconnect}
 get deviceKey(){return this.#device?.id??null}
 get connected(){return Boolean(this.#device?.gatt?.connected&&this.#characteristic)}
 async connect(){
  if(!globalThis.isSecureContext||!navigator.bluetooth)throw Error('Web Bluetooth no disponible. Abre este sitio en Chrome compatible mediante HTTPS.');
  // The proprietary service is not advertised: request it as an optional service.
  this.#device=await navigator.bluetooth.requestDevice({filters:[{namePrefix:'Pocket Control'}],optionalServices:[SERVICE]});
  this.#device.addEventListener('gattserverdisconnected',this.#lost);
  try{
   const server=await this.#device.gatt.connect(),service=await server.getPrimaryService(SERVICE);
   this.#characteristic=await service.getCharacteristic(CHAR);
   if(!this.#characteristic.properties.notify||!this.#characteristic.properties.writeWithoutResponse)throw Error('El canal AF40 no tiene las propiedades requeridas');
   return this.#device.name;
  }catch(e){this.disconnect();throw e}
 }
 #lost=()=>{this.#characteristic=null;this.#onDisconnect()}
 disconnect(){if(this.#device){this.#device.removeEventListener('gattserverdisconnected',this.#lost);if(this.#device.gatt.connected)this.#device.gatt.disconnect()}this.#device=null;this.#characteristic=null}
 async query(name,index){
  if(this.#busy)throw Error('Consulta en curso');if(!this.connected)throw Error('Conecta el pedal primero');
  this.#busy=true;const c=this.#characteristic,collector=new QueryCollector(name,index);let error=null;
  const receive=e=>{try{const v=e.target.value;collector.offer(new Uint8Array(v.buffer,v.byteOffset,v.byteLength).slice())}catch(e){error=e}};
  try{
   c.addEventListener('characteristicvaluechanged',receive);
   await c.startNotifications();await sleep(250);
   // Subscription can replay stale data; begin a new ACK epoch after subscription.
   collector.acked=false;collector.result=null;collector.error=null;error=null;
   await c.writeValueWithoutResponse(queryFrame(name,index)); // allowlisted read query only
   const start=Date.now();let completeAt=0;
   while(Date.now()-start<10000){if(error)throw error;if(!this.connected)throw Error('Conexión perdida durante la consulta');if(collector.result){if(!completeAt)completeAt=Date.now();if(Date.now()-completeAt>1000)break}await sleep(75)}
   return collector.finish()
  } finally {c.removeEventListener('characteristicvaluechanged',receive);try{await c.stopNotifications()}catch{}this.#busy=false}
 }
 async identity(){return deviceInfo(await this.query('DEVICE_INFO'))}
 async list(){return userList(await this.query('USER_PRESETS'))}
 async factory(){return factoryList(await this.query('FACTORY_PRESETS'))}
 async current(){const b=await this.query('CURRENT_PRESET');if(b.length!==1)throw Error('Preset activo no válido');return b[0]}
 async read(id){return new Preset(await this.query('PRESET_DETAILS',id))}
 async writePreset(preset){
  if(!(preset instanceof Preset))throw Error('Snapshot inválido');
  if(this.#busy||!this.connected)throw Error('Canal BLE ocupado o desconectado');
  const frames=presetWriteFrames(preset.bytes),c=this.#characteristic;this.#busy=true;
  const receive=()=>{}; // ACK is transport evidence, never persistence.
  try{
   c.addEventListener('characteristicvaluechanged',receive);
   await c.startNotifications();await sleep(800);
   for(const frame of frames){if(!this.connected)throw Error('Conexión perdida durante el envío');await c.writeValueWithoutResponse(frame);await sleep(100)}
   await sleep(4000);
   if(!this.connected)throw Error('El pedal se desconectó después del envío');
  }finally{c.removeEventListener('characteristicvaluechanged',receive);try{await c.stopNotifications()}catch{}this.#busy=false}
 }
}
// Explicit simulation: never accesses Bluetooth.
export class DemoTransport {
 constructor(){this.store=new Map(Array.from({length:16},(_,i)=>[i+10,Preset.empty(i+10)]));this.store.set(11,this.store.get(11).tonegrid());this.connected=false}
 async connect(){this.connected=true;return 'Simulador QCT-4'}
 disconnect(){this.connected=false}
 async identity(){return {name:'Simulador QCT-4',hardware:'V02',firmware:'V1.0.9'}}
 async list(){return [...this.store.values()].map(p=>({id:p.id,name:p.name}))}
 async current(){return 11}
 async factory(){return Array.from({length:10},(_,i)=>({id:i,name:'Factory '+(i+1)}))}
 async read(id){const p=this.store.get(id)??(id>=0&&id<10?Preset.empty(id,'Factory '+(id+1)):null);if(!p)throw Error('Preset inexistente');return new Preset(p.bytes)}
 async save(p){this.store.set(p.id,new Preset(p.bytes));return this.read(p.id)}
}

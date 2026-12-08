/** Neural speech runs in a separate worker; playback is unlocked by the initial click.
 * The model executes locally, without a metered API or sending scripts to a TTS service.
 */
type Status = 'idle' | 'loading' | 'ready' | 'failed';
let status: Status = 'idle';
let progress = 0;
let worker: Worker | null = null;
let context: AudioContext | null = null;
let active: AudioBufferSourceNode | null = null;
let sequence = 0;
let epoch = 0;
let warmTimer: ReturnType<typeof setTimeout> | null = null;
const pending = new Map<number, {resolve: (v: AudioBuffer) => void; reject: (e: Error) => void; timer: ReturnType<typeof setTimeout>}>();
const listeners = new Set<(status: Status, progress: number) => void>();
function notify() { for (const listener of listeners) listener(status,progress); }
export function voiceStatus() { return status; }
export function neuralPlaybackReady() { return status==='ready' && context?.state==='running'; }
export function subscribeVoice(listener: (s: Status, p: number)=>void) { listeners.add(listener); listener(status,progress); return () => {listeners.delete(listener);}; }
function fail(reason: string) {
  status='failed'; if(warmTimer) clearTimeout(warmTimer);
  worker?.terminate(); worker=null;
  for(const entry of pending.values()){clearTimeout(entry.timer);entry.reject(new Error(reason));}
  pending.clear(); notify();
}
export function warmNeuralVoice() {
  try {
    context ??= new AudioContext();
    // Resume even if the model was already loaded before the listener clicked.
    void context.resume().catch(()=>{});
    if(status==='loading'||status==='ready')return;
    status='loading'; progress=0; notify();
    worker=new Worker(new URL('./voice.worker.ts',import.meta.url),{type:'module'});
    worker.onmessage=({data})=>{
      if(data.type==='progress'){progress=data.percent;notify();}
      if(data.type==='ready'){if(warmTimer)clearTimeout(warmTimer);status='ready';progress=100;notify();}
      if(data.type==='error'){
        if(!data.id){fail(data.message);return;}
        const job=pending.get(data.id);if(job){clearTimeout(job.timer);pending.delete(data.id);job.reject(new Error(data.message));}
      }
      if(data.type==='audio'){
        const job=pending.get(data.id);if(!job)return;
        clearTimeout(job.timer);pending.delete(data.id);
        context!.decodeAudioData(data.wav).then(job.resolve,job.reject);
      }
    };
    worker.onerror=()=>fail('No se pudo inicializar la voz local');
    warmTimer=setTimeout(()=>fail('Tiempo de preparación de voz agotado'),180000);
    worker.postMessage({type:'warm'});
  } catch(e) {fail(String(e));}
}
export function prepareSpeech(text:string):Promise<AudioBuffer> {
  if(status!=='ready'||!worker)return Promise.reject(new Error('Voz local aún no disponible'));
  const id=++sequence;
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{pending.delete(id);reject(new Error('La voz tardó demasiado'));},45000);
    pending.set(id,{resolve,reject,timer});worker!.postMessage({type:'synthesize',id,text});
  });
}
export async function playPreparedSpeech(buffer:AudioBuffer, volume:number, onStart:()=>void):Promise<void>{
  if(!context)throw new Error('Audio no desbloqueado');
  const current=epoch;
  await context.resume();
  if(current!==epoch)throw new Error('Locución cancelada');
  return new Promise((resolve,reject)=>{
    const ctx=context!;
    const node=ctx.createBufferSource();
    const gain=ctx.createGain();
    node.buffer=buffer;gain.gain.value=Math.max(0,Math.min(1,volume));node.connect(gain);gain.connect(ctx.destination);
    active=node;
    node.onended=()=>{node.disconnect();gain.disconnect();if(active===node)active=null;if(current===epoch)resolve();else reject(new Error('Locución cancelada'));};
    try {node.start();onStart();}catch(e){if(active===node)active=null;reject(e);}
  });
}
export function cancelNeuralSpeech(){epoch++;if(active){try{active.stop();}catch{}active=null;}}

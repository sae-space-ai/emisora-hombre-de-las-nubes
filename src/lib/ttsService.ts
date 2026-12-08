import { neuralPlaybackReady, cancelNeuralSpeech, playPreparedSpeech, prepareSpeech, voiceStatus, warmNeuralVoice } from './neuralVoice';
let voice: SpeechSynthesisVoice | null = null;
let generation=0;
let unlocked=false;
function loadVoices() {
  const voices=window.speechSynthesis?.getVoices()||[];
  // A known female Spanish voice is acceptable; never silently select a male/default foreign voice.
  voice=voices.find(v=>v.lang.startsWith('es')&&/sevill|andaluz|andaluc/i.test(v.name)&&/female|mujer|femenin/i.test(v.name))
    ||voices.find(v=>v.lang==='es-ES'&&/elvira|helena|laura|monica|mónica|female|mujer|femenin|paulina|sara|isabel|lucia|lucía/i.test(v.name))
    ||null;
}
export function initTTSSystem(){loadVoices();window.speechSynthesis?.addEventListener('voiceschanged',loadVoices);}
export async function unlockTTS(){loadVoices();unlocked=true;warmNeuralVoice();return true;}
export function isTTSReady(){return !!voice || neuralPlaybackReady();}
export function getTTSDebugInfo(){return {available:isTTSReady(),voicesLoaded:!!voice,ttsUnlocked:unlocked,spanishVoice:voice?.name||null,totalVoices:window.speechSynthesis?.getVoices().length||0};}
export function stopTTS(){generation++;window.speechSynthesis?.cancel();cancelNeuralSpeech();}
type Options={onStart?:()=>void;volume?:number;prepared?:Promise<AudioBuffer>;onDuration?:(seconds:number,method:'audio-buffer'|'native-clock')=>void};
export function speakAd(script:string,onEnd?:()=>void,onError?:(error:string)=>void,options:Options={}){
  stopTTS();const current=generation;let started=false,finished=false,startedAt=0;
  const start=()=>{if(current===generation&&!started&&!finished){started=true;startedAt=performance.now();options.onStart?.();}};
  const end=(seconds?:number)=>{if(current===generation&&!finished){finished=true;options.onDuration?.(seconds??Math.max(0,(performance.now()-startedAt)/1000),seconds===undefined?'native-clock':'audio-buffer');onEnd?.();}};
  const error=(e:unknown)=>{if(current===generation&&!finished){finished=true;onError?.(String(e));}};
  const neural=async()=>{try{const buffer=await(options.prepared||prepareSpeech(script));if(current!==generation)return;await playPreparedSpeech(buffer,options.volume??1,start);end(buffer.duration);}catch(e){error(e);}};
  // Prefer locally prepared voice when available; native voice is a fallback during first download.
  if(neuralPlaybackReady()){void neural();return;}
  if(!voice||!window.speechSynthesis){error(new Error('Voz femenina aún en preparación'));return;}
  const utterance=new SpeechSynthesisUtterance(script);
  utterance.voice=voice;utterance.lang='es-ES';utterance.rate=0.94;utterance.volume=options.volume??1;
  let timer: ReturnType<typeof setTimeout>;
  utterance.onstart=()=>{clearTimeout(timer);start();};
  utterance.onend=()=>{clearTimeout(timer);if(started)end();else error('La voz no llegó a comenzar');};
  utterance.onerror=e=>{clearTimeout(timer);if(current!==generation||finished)return;if(!started&&neuralPlaybackReady())void neural();else error(e.error);};
  timer=setTimeout(()=>{if(current!==generation||started||finished)return;window.speechSynthesis.cancel();error('La voz no llegó a comenzar');},5000);
  try{window.speechSynthesis.speak(utterance);}catch(e){clearTimeout(timer);error(e);}
}
export type BulletinProgress={completed:number;total:number;seconds:number;method:'audio-buffer'|'native-clock'|'mixed'};
export function speakBulletin(script:string,onStart:()=>void,onFinish:(ok:boolean,seconds:number)=>void,volume=1,onGap?:()=>void,onProgress?:(progress:BulletinProgress)=>void):()=>void{
  const chunks:string[]=[];
  for(const paragraph of script.split(/\n+/)){
    const words=paragraph.trim().split(/\s+/).filter(Boolean);
    while(words.length){let count=Math.min(45,words.length);if(count<words.length)for(let i=count-1;i>=24;i--)if(/[.!?;:]$/.test(words[i])){count=i+1;break;}chunks.push(words.splice(0,count).join(' '));}
  }
  let done=false;let total=0;let completed=0;let method:BulletinProgress['method']='audio-buffer';let gap: ReturnType<typeof setTimeout>|null=null;let position=0;let timer:ReturnType<typeof setTimeout>|null=null;
  let prepared:Promise<AudioBuffer>|undefined;
  const prefetch=(index:number)=>{if(neuralPlaybackReady()&&chunks[index]){const p=prepareSpeech(chunks[index]);void p.catch(()=>{});return p;}return undefined;};
  const finish=(ok:boolean)=>{if(done)return;done=true;if(timer)clearTimeout(timer);if(gap)clearTimeout(gap);if(!ok)stopTTS();onFinish(ok,Math.round(total));};
  const next=()=>{
    if(done)return;if(timer)clearTimeout(timer);if(position>=chunks.length){finish(true);return;}
    const chunk=chunks[position++];const current=prepared;let settled=false;
    const settle=(ok:boolean)=>{if(done||settled)return;settled=true;if(timer)clearTimeout(timer);if(gap)clearTimeout(gap);if(ok)next();else finish(false);};
    timer=setTimeout(()=>settle(false),65000);
    if(position>1)gap=setTimeout(()=>{if(!settled&&!done)onGap?.();},700);
    speakAd(chunk,()=>settle(true),()=>settle(false),{volume,prepared:current,onDuration:(seconds,mode)=>{if(!done&&!settled){if(completed===0)method=mode;else if(method!==mode)method='mixed';total+=seconds;completed++;onProgress?.({completed,total:chunks.length,seconds:Math.round(total),method});}},onStart:()=>{if(!done){if(gap)clearTimeout(gap);onStart();prepared=prefetch(position);}}});
  };
  prepared=prefetch(0);next();return()=>finish(false);
}

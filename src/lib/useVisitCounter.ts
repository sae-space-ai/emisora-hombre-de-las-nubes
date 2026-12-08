import { useEffect, useState } from 'react';
const KEY='radio_visit_token_v1';
let memoryToken:string|undefined;
let registration:Promise<number>|undefined;
function token(){
  if(memoryToken)return memoryToken;
  try {
    const saved=sessionStorage.getItem(KEY);
    if(saved){const data=JSON.parse(saved);if(typeof data.token==='string'&&Date.now()-data.created<86400000){memoryToken=data.token;return memoryToken!;}}
  } catch {}
  memoryToken=crypto.randomUUID();
  try{sessionStorage.setItem(KEY,JSON.stringify({token:memoryToken,created:Date.now()}));}catch{}
  return memoryToken;
}
async function requestCount(register:boolean){
  const response=await fetch('/api/visits',register?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token:token()}),cache:'no-store',signal:AbortSignal.timeout(8000)}:{cache:'no-store',signal:AbortSignal.timeout(8000)});
  if(!response.ok)throw Error('Visit counter unavailable');
  const data=await response.json();
  if(!Number.isSafeInteger(data.total)||data.total<0)throw Error('Invalid count');
  return data.total as number;
}
function recordOnce(){return registration??=(requestCount(true).catch(error=>{registration=undefined;throw error;}));}
export function useVisitCounter(){
  const [total,setTotal]=useState<number|null>(null);
  const [error,setError]=useState(false);
  useEffect(()=>{
    let active=true;
    async function update(register:boolean){
      try{const value=register?await recordOnce():await requestCount(false);if(active){setTotal(value);setError(false);}}
      catch{if(active)setError(true);}
    }
    void update(true);
    const refresh=()=>{if(document.visibilityState==='visible')void update(!registration);};
    const timer=setInterval(refresh,120000);
    window.addEventListener('online',refresh);document.addEventListener('visibilitychange',refresh);
    return()=>{active=false;clearInterval(timer);window.removeEventListener('online',refresh);document.removeEventListener('visibilitychange',refresh);};
  },[]);
  return {total,error};
}

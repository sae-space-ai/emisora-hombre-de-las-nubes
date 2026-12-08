import {handleVisits} from './api/visits.js';
import {onRequestGet} from './api/news.js';
export default { async fetch(request,env,ctx) {
  const url = new URL(request.url);
  if(url.pathname==='/api/visits')return handleVisits(request,env);
  if(url.pathname==='/api/news') {
    if(request.method!=='GET')return new Response('Method not allowed',{status:405,headers:{Allow:'GET'}});
    return onRequestGet({request,waitUntil:promise=>ctx.waitUntil(promise)});
  }
  return env.ASSETS.fetch(request);
}};

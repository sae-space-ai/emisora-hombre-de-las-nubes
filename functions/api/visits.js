// Production and previews use separate durable counters; test requests never inflate production.
const API_HEADERS={'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'};
const reply=(body,status=200,extra={})=>Response.json(body,{status,headers:{...API_HEADERS,...extra}});
const UUID=/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export function counterScope(url){return ['radio-hombre-de-las-nubes-v2.pages.dev','radio.profmanuelgago.pw'].includes(new URL(url).hostname)?'public':'preview';}
export async function handleVisits(request,env){
  const url=new URL(request.url);
  if(!['GET','POST'].includes(request.method))return reply({error:'Método no permitido'},405,{Allow:'GET, POST'});
  let token=null;
  if(request.method==='POST'){
    if(request.headers.get('Origin')!==url.origin||!request.headers.get('Content-Type')?.toLowerCase().startsWith('application/json'))return reply({error:'Origen no permitido'},403);
    if(Number(request.headers.get('Content-Length')||0)>512)return reply({error:'Solicitud demasiado larga'},413);
    try{const raw=await request.text();if(raw.length>512)return reply({error:'Solicitud demasiado larga'},413);const parsed=JSON.parse(raw);token=parsed?.token;if(typeof token!=='string'||!UUID.test(token))return reply({error:'Identificador no válido'},400)}catch{return reply({error:'Solicitud no válida'},400);}
  }
  if(!env.RADIO_VISITS)return reply({error:'Contador temporalmente no disponible'},503);
  try{
    const stub=env.RADIO_VISITS.getByName(counterScope(request.url));
    const data=token?await stub.recordVisit(token):{total:await stub.getTotal()};
    if(!Number.isSafeInteger(data.total)||data.total<0)throw Error('Invalid counter');
    return reply(data);
  }catch{return reply({error:'Contador temporalmente no disponible'},503);}
}

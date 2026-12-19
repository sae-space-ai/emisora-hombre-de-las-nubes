import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import ts from 'typescript';

const read = file => fs.readFileSync(new URL('../' + file, import.meta.url), 'utf8');
const timing = read('src/lib/adTiming.ts');
const transpile = code => ts.transpileModule(code, {
  compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020, esModuleInterop: true },
  reportDiagnostics: true,
}).outputText;
const runTs = (source, requireFn = () => { throw Error('Dependencia imprevista'); }, extra = {}) => {
  const module = { exports: {} };
  vm.runInNewContext(transpile(source), {
    module, exports: module.exports, require: requireFn, console, Math, Number, ...extra,
  });
  return module.exports;
};
const timingExports = runTs(timing);
const { nextAdMark, isAdDue, AD_INTERVAL_SECONDS, AD_FIRST_SPOT_SECONDS, AD_RETRY_SECONDS, nextAdDelay, AD_SPOT_DURATION_MS, isCommercialHours } = timingExports;
assert.equal(AD_INTERVAL_SECONDS, 20);
assert.equal(AD_FIRST_SPOT_SECONDS, 20);
assert.equal(nextAdDelay(true), 20);
assert.equal(nextAdDelay(false), AD_RETRY_SECONDS);
assert.equal(isAdDue(19.99, AD_INTERVAL_SECONDS, true, false, true), false);
assert.equal(isAdDue(20, AD_INTERVAL_SECONDS, true, false, true), true);
assert.equal(isCommercialHours(new Date("2026-12-19T07:00:00Z")),true);
assert.equal(isCommercialHours(new Date("2026-12-19T19:00:00Z")),false);
assert.equal(isCommercialHours(new Date("2026-07-01T06:00:00Z")),true);
assert.equal(AD_SPOT_DURATION_MS, 15000);
const timingSource = read('src/lib/adTiming.ts');
assert.match(timingSource, /AD_SPOT_WATCHDOG_MS = 60_000/);
for (const [time, next] of [[0,20],[19.99,20],[20,40],[20.2,40],[39.9,40],[40,60]]) {
  assert.equal(nextAdMark(time), next, 'Umbral ' + time);
}
assert.equal(isAdDue(9.99,10,true,false,true),false);
assert.equal(isAdDue(10,10,true,false,true),true);
assert.equal(isAdDue(20.05,20,true,false,true),true);
assert.equal(isAdDue(10,10,false,false,true),false,'No anunciar en pausa');
assert.equal(isAdDue(10,10,true,true,true),false,'No solapar anuncios');
assert.equal(isAdDue(10,10,true,false,false),false,'Respetar publicidad desactivada');
assert.equal(isAdDue(Number.NaN,10,true,false,true),false);
const catalog = JSON.parse(read('src/data/advertisers.json'));
const advertisers = catalog.filter(a=>a.enabled);
assert.equal(catalog.length,118,'Conservar todas las fichas documentales');
assert.equal(catalog.filter(a=>!a.enabled).length,3,'Pausar tres fichas de actividad dudosa');
assert.ok(catalog.filter(a=>!a.enabled).every(a=>a.locationStatus==='revision_pendiente' && a.locationSource && a.locationEvidence));
assert.ok(advertisers.length >= 100, 'Catálogo ampliado a más de 100 empresas');
const documented = advertisers.filter(a=>a.locationStatus);
assert.equal(documented.length,105);
assert.ok(documented.every(a=>a.duration>=15), 'Mínimo de 15 segundos');
assert.ok(documented.every(a=>a.sourceUrl && a.sourceUrl.startsWith('https://')), 'Fuentes de los anunciantes');
assert.ok(advertisers.every(a=>a.sponsored === false), 'No atribuir patrocinio');
assert.ok(advertisers.every(a=>!a.adScript.toLowerCase().includes('negocio de utrera')), 'Frase prohibida');
assert.ok(documented.every(a=>a.slogan && a.adScript.includes(a.slogan)), 'Eslogan específico por empresa');
assert.equal(new Set(documented.map(a=>a.slogan)).size, documented.length, 'Ningún eslogan se repite');
assert.ok(documented.every(a=>a.adScript.trim().split(/\s+/).length >= 43), 'Cuñas con contenido hablado suficiente');
assert.equal(new Set(advertisers.map(a=>a.id)).size, advertisers.length, 'Nombres únicos');
const schedulerSource = read('src/lib/adScheduler.ts');
const { adScheduler } = runTs(schedulerSource, path => {
  if (path === './adTiming') return timingExports;
  assert.equal(path, '../data/advertisers.json');
  return catalog;
});
assert.equal(adScheduler.getCatalog().length,118);
assert.equal(adScheduler.getAllAdvertisers().length,115);
const selected = Array.from({length:advertisers.length*3}, () => adScheduler.getNextAd().id);
for(let i=0;i<selected.length;i++) {
  if(i) assert.notEqual(selected[i],selected[i-1], 'No repetir cuñas contiguas');
}
for(let i=0;i<3;i++) {
  assert.equal(new Set(selected.slice(i*advertisers.length,(i+1)*advertisers.length)).size,
    advertisers.length, 'Todas las cuñas antes de repetir');
}
const appSource = read('src/App.tsx');
assert.ok(appSource.includes('url: getStreamUrl(item.track.id)'), 'Usar URL de la pista seleccionada');
assert.ok(!appSource.includes('audio.src = store.streamUrl!'), 'No usar URL obsoleta');
assert.ok(appSource.includes('onTime: handleMusicTimeUpdate'));
assert.ok(!appSource.includes('await unlockTTS()'), 'No bloquear inicio por TTS');
assert.ok(appSource.includes('minimumReached && voiceFinished'), 'Esperar mínimo y final de voz');
assert.ok(appSource.includes('AD_SPOT_WATCHDOG_MS'), 'Fail-safe de síntesis');
console.log('PASS: música 20 s + cuña >= 15 s sin recortes + '+advertisers.length+' anunciantes + rotación');
const statuses=new Set(['direccion_documentada','calle_documentada','revision_pendiente']);
assert.ok(catalog.filter(a=>a.locationStatus).every(a=>statuses.has(a.locationStatus)&&a.locationCheckedAt==='2026-12-11'&&a.locationEvidence));
for(const a of catalog.filter(a=>a.locationStatus)) {
  if(a.locationStatus==='revision_pendiente'){assert.equal(a.address,'Utrera, Sevilla');continue;}
  assert.notEqual(a.address,'Utrera, Sevilla');
  assert.match(a.adScript,/Utrera/i);
  const street=a.address.split(',')[0].replace('A-362','A trescientos sesenta y dos').replace('Juan XXIII','Juan veintitrés').replace('Pío XII','Pío doce');
  assert.ok(a.adScript.toLowerCase().includes(street.toLowerCase()),a.name+' · dirección incluida en la locución');
}
for (const [id,address] of Object.entries({tourplanet_viajes:'Calle San Vicente, bloque 3, local 8',bar_la_reja:'Calle Álvarez Quintero, 10',bigote:'Avenida General Giráldez, 2',supermercado_coviran:'Calle Santiago Apóstol, 32'})) {
  const item=catalog.find(a=>a.id===id);
  assert.ok(item.address.startsWith(address) && item.adScript.includes(address) && item.locationSource);
}
assert.ok(!selected.some(id=>catalog.some(a=>a.id===id&&!a.enabled)),'Las fichas pausadas no se emiten');
console.log('PASS: dirección locutada y estado documental de todas las reseñas; sin números inventados');

// Pruebas de persistencia, prioridad temporal, variedad y fallos de almacenamiento.
const memory = new Map();
const localStorage = {getItem: k => memory.get(k) ?? null, setItem: (k,v) => memory.set(k,v)};
const { AdScheduler, sectorOf } = runTs(schedulerSource, path => path === './adTiming' ? timingExports : catalog, {localStorage});
const fresh = () => new AdScheduler();
let rotation = fresh();
const newIds = new Set(catalog.slice(-10).map(a => a.id));
const first = rotation.selectNextAd();
assert.ok(newIds.has(first.id));
assert.equal(memory.size,0,'No contabilizar una locución que no ha empezado');
rotation.recordAdStarted(first);
const firstCycle = [first];
for(let i=1;i<advertisers.length;i++){
  rotation = fresh(); // cada cuña simula una recarga completa de la página
  const next=rotation.getNextAd();
  const previous=firstCycle.at(-1);
  const remaining=advertisers.filter(a=>!firstCycle.some(p=>p.id===a.id));
  if(remaining.some(a=>sectorOf(a.category)!==sectorOf(previous.category))) {
    assert.notEqual(sectorOf(next.category),sectorOf(previous.category));
  }
  firstCycle.push(next);
}
assert.equal(new Set(firstCycle.map(a=>a.id)).size,115);
assert.ok(firstCycle.slice(0,20).filter(a=>newIds.has(a.id)).length===10);
const secondCycle = Array.from({length:115},()=>fresh().getNextAd());
assert.equal(new Set(secondCycle.map(a=>a.id)).size,115);
assert.notEqual(firstCycle.at(-1).id,secondCycle[0].id);
assert.equal(JSON.parse([...memory.values()][0]).completedFirstCycle,true);
const offline = runTs(schedulerSource, path => path === './adTiming' ? timingExports : catalog, {localStorage: {getItem(){throw Error('denied')},setItem(){throw Error('denied')}}}).adScheduler;
assert.equal(new Set(Array.from({length:115},()=>offline.getNextAd().id)).size,115);
assert.match(appSource,/adScheduler.recordAdStarted\(advertiser\)/);
assert.match(appSource,/lastMusicPositionRef.current = audio.currentTime/);
console.log('PASS: 115 cuñas por vuelta, recargas, diversidad sectorial, prioridad de las diez nuevas, horario Madrid y almacenamiento bloqueado');

// Every commercial card has a map link with territorial context and honest precision.
const { businessLocation } = runTs(read('src/lib/businessLocation.ts'));
for (const ad of catalog) {
  const loc = businessLocation(ad);
  const url = new URL(loc.href);
  assert.equal(url.origin, 'https://www.google.com');
  assert.equal(url.pathname, '/maps/search/');
  assert.equal(url.searchParams.get('api'), '1');
  const q = url.searchParams.get('query');
  assert.ok(q.includes(ad.name) && q.includes('Utrera, Sevilla, España'), ad.name);
  if (ad.locationStatus === 'direccion_documentada') {
    assert.ok(q.includes(ad.address) && loc.documented);
  } else {
    assert.ok(!loc.documented && loc.label.startsWith('Buscar'));
  }
}
for (const file of ['src/components/RadioPlayer.tsx','src/components/LocalAdvertisers.tsx']) {
  const src = read(file);
  assert.match(src, /href=\{businessLocation\(/);
  assert.match(src, /target="_blank" rel="noopener noreferrer"/);
}
console.log('PASS: 118 enlaces de mapa, precisión documental y apertura en nueva pestaña');

const {accumulateMusicSeconds}=timingExports;
assert.equal(accumulateMusicSeconds(0,20,19,19,true),19);
assert.equal(accumulateMusicSeconds(19,20,1,1,true),20);
assert.equal(accumulateMusicSeconds(19,20,1,1,false),19,'No music accrual during ads or news');
assert.equal(accumulateMusicSeconds(10,20,50,.5,true),10,'Seek not counted');
assert.equal(accumulateMusicSeconds(0,20,20,20,true),20,'Background timer delay accepted');
assert.equal(accumulateMusicSeconds(0,20,25,25,true),20,'Never stack overdue ads');
console.log('PASS: 20 seconds of actual playback, no overlapping news or spots, background timer recovery');

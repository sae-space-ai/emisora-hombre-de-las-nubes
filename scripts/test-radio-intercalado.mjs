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
const runTs = (source, requireFn = () => { throw Error('Dependencia imprevista'); }) => {
  const module = { exports: {} };
  vm.runInNewContext(transpile(source), {
    module, exports: module.exports, require: requireFn, console, Math, Number,
  });
  return module.exports;
};
const { nextAdMark, isAdDue, AD_INTERVAL_SECONDS, AD_SPOT_DURATION_MS } = runTs(timing);
assert.equal(AD_INTERVAL_SECONDS, 10);
assert.equal(AD_SPOT_DURATION_MS, 15000);
const timingSource = read('src/lib/adTiming.ts');
assert.match(timingSource, /AD_SPOT_WATCHDOG_MS = 60_000/);
for (const [time, next] of [[0,10],[9.99,10],[10,20],[10.2,20],[19.9,20],[20,30],[120.5,130]]) {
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
assert.equal(catalog.length,108,'Conservar todas las fichas documentales');
assert.equal(catalog.filter(a=>!a.enabled).length,3,'Pausar tres fichas de actividad dudosa');
assert.ok(catalog.filter(a=>!a.enabled).every(a=>a.locationStatus==='revision_pendiente' && a.locationSource && a.locationEvidence));
assert.ok(advertisers.length >= 100, 'Catálogo ampliado a más de 100 empresas');
assert.ok(advertisers.every(a=>a.duration>=15), 'Mínimo de 15 segundos');
assert.ok(advertisers.every(a=>a.sourceUrl && a.sourceUrl.startsWith('https://')), 'Fuentes de los anunciantes');
assert.ok(advertisers.every(a=>a.sponsored === false), 'No atribuir patrocinio');
assert.ok(advertisers.every(a=>!a.adScript.toLowerCase().includes('negocio de utrera')), 'Frase prohibida');
assert.ok(advertisers.every(a=>a.slogan && a.adScript.includes(a.slogan)), 'Eslogan específico por empresa');
assert.equal(new Set(advertisers.map(a=>a.slogan)).size, advertisers.length, 'Ningún eslogan se repite');
assert.ok(advertisers.every(a=>a.adScript.trim().split(/\s+/).length >= 43), 'Cuñas con contenido hablado suficiente');
assert.equal(new Set(advertisers.map(a=>a.id)).size, advertisers.length, 'Nombres únicos');
const schedulerSource = read('src/lib/adScheduler.ts');
const { adScheduler } = runTs(schedulerSource, path => {
  assert.equal(path, '../data/advertisers.json');
  return catalog;
});
assert.equal(adScheduler.getCatalog().length,108);
assert.equal(adScheduler.getAllAdvertisers().length,105);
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
console.log('PASS: música 10 s + cuña >= 15 s sin recortes + '+advertisers.length+' anunciantes + rotación');
const statuses=new Set(['direccion_documentada','calle_documentada','revision_pendiente']);
assert.ok(catalog.every(a=>statuses.has(a.locationStatus)&&a.locationCheckedAt==='2026-12-11'&&a.locationEvidence));
for(const a of catalog) {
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

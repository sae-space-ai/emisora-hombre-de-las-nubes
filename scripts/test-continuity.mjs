import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseFeed, deduplicate, SOURCES, madridDay, parseAgenda, applyVerifiedAgendaBackup} from '../functions/api/news.js';
const module = {exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/continuousAudio.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module,exports:module.exports,Date,setTimeout,clearTimeout,setInterval,clearInterval});
const {ContinuousAudio,readMusicClock}=module.exports;
assert.equal(readMusicClock({currentTime:71.87,duration:203.14},202).progress,71);
assert.equal(readMusicClock({currentTime:71.87,duration:Infinity},202).duration,202);
assert.equal(readMusicClock({currentTime:0,duration:203.14},202).duration,204);
assert.equal(readMusicClock({currentTime:NaN,duration:NaN},204).progress,0);
console.log('PASS: actual music clock and decoded duration with metadata fallback');
class MockAudio extends EventTarget {
  src=''; volume=0; paused=true; readyState=4; currentTime=0; ended=false; seeking=false; error=null; loads=0; plays=0; fail=false;
  load(){this.loads++;this.currentTime=0;this.ended=false;this.error=null;}
  play(){this.plays++; if(this.fail){this.dispatchEvent(new Event('error'));return Promise.reject(Error('failed'));}this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}
  pause(){this.paused=true;}
  removeAttribute(){this.src='';}
}
const tracks=['a','b','c','d'].map(id=>({id,url:'https://test.invalid/'+id}));let i=0;const decks=[],heard=[],errors=[];
const engine=new ContinuousAudio({peek:()=>tracks[i]??null,take:()=>tracks[i++]??null,onTrack:t=>heard.push(t.id),onPlaying:()=>{},onError:e=>errors.push(e),onTime:()=>{},onSeek:()=>{}},()=>{const d=new MockAudio();decks.push(d);return d;});
engine.start();assert.deepEqual(heard,['a']);assert.equal(decks[1].src,tracks[1].url);assert.equal(decks[1].loads,1);assert.equal(i,1,'Preloading does not consume queue');
engine.setVolume(.8,true);await new Promise(r=>setTimeout(r,260));assert.ok(Math.abs(decks[0].volume-.144)<.001);assert.equal(decks[0].paused,false);
decks[0].dispatchEvent(new Event('ended'));assert.deepEqual(heard,['a','b']);assert.equal(decks[1].loads,1,'Reuse preloaded buffer');assert.equal(decks[1].volume,.144,'Ducking survives handoff');
decks[0].dispatchEvent(new Event('error'));assert.equal(i,2,'Inactive deck cannot advance');
engine.pause();assert.equal(decks[1].paused,true);engine.resume();assert.equal(i,2,'Resume does not consume queue');
decks[0].fail=true;decks[1].dispatchEvent(new Event('ended'));await new Promise(r=>setTimeout(r,160));assert.deepEqual(heard,['a','b','c','d']);assert.equal(errors.length,1,'Media error plus rejected play advance only once');
engine.dispose();assert.ok(decks.every(x=>x.paused));console.log('PASS: preload, order, ducking, pause/resume, stale events, exactly-once recovery');
const now=Date.parse('2026-12-08T12:05:00Z'); const rss=`<rss><channel><item><title>Utrera - información local</title><link>https://www.utreradigital.com/web/a/</link><description>Resumen con datos &amp; fuente.</description><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Vieja noticia</title><link>https://www.utreradigital.com/web/b/</link><description>Pasado</description><pubDate>Mon, 30 Nov 2026 10:00:00 GMT</pubDate></item><item><title>Futuro</title><link>https://www.utreradigital.com/web/c/</link><pubDate>Tue, 08 Dec 2026 20:00:00 GMT</pubDate></item><item><title>Falsa procedencia</title><link>https://example.com/</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
const items=parseFeed(rss,SOURCES.find(s=>s.url.includes('utreradigital.com')),now);assert.equal(items.length,1);assert.equal(items[0].summary,'Resumen con datos & fuente.');assert.equal(madridDay(Date.parse('2026-12-07T23:30:00Z')),madridDay(now));assert.equal(deduplicate([...items,...items]).length,1);console.log('PASS: Madrid day, future and stale rejection, host validation, deduplication');
const editorialModule={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/newsEditorial.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:editorialModule,exports:editorialModule.exports,Date,Intl});
const {buildLocalBulletin,narrateStory}=editorialModule.exports;
const newsFixture={...items[0],title:'El concierto de Utrera se celebrará el 18 de diciembre',summary:'El programa incluye obras de compositores locales.',verified:true};
const bulletin=buildLocalBulletin([newsFixture,{...newsFixture,storyId:'old',publishedAt:'2026-11-30T10:00:00Z'},{...newsFixture,storyId:'wrong',verified:false}],now);
assert.equal(bulletin.sources.length,1);
assert.ok(bulletin.script.includes('Según informa Utrera Digital'));
assert.ok(bulletin.script.includes(newsFixture.title));
assert.ok(bulletin.script.includes(newsFixture.summary));
assert.ok(!bulletin.script.includes('Desde nuestra perspectiva editorial:'));

assert.ok(narrateStory({...newsFixture,platform:'youtube',source:'Canal local'},1).includes('ha publicado un vídeo'));
assert.ok(narrateStory({...newsFixture,title:'Un incendio moviliza a los bomberos'},0).includes(newsFixture.summary));
assert.ok(bulletin.script.includes('8 de diciembre de 2026'));
console.log('PASS: each story has an attributed factual core, Madrid dateline and source filtering');
let blocked=0, autoplayErrors=0, tracksConsumed=0; const autoplayDecks=[];
class RestrictiveAudio extends MockAudio {
  play(){this.plays++;if(this.plays===1){const err=Error('Browser requires user gesture');err.name='NotAllowedError';return Promise.reject(err);}this.paused=false;this.dispatchEvent(new Event('playing'));return Promise.resolve();}
}
const auto=new ContinuousAudio({peek:()=>tracks[tracksConsumed]??null,take:()=>tracks[tracksConsumed++]??null,onTrack:()=>{},onPlaying:()=>{},onError:()=>autoplayErrors++,onAutoplayBlocked:()=>blocked++,onTime:()=>{},onSeek:()=>{}},()=>{const deck=new RestrictiveAudio();autoplayDecks.push(deck);return deck;});
auto.start();await new Promise(r=>setTimeout(r,10));assert.equal(blocked,1);assert.equal(autoplayErrors,0);assert.equal(tracksConsumed,1);auto.resume();assert.equal(tracksConsumed,1);assert.equal(autoplayDecks[0].paused,false);auto.dispose();
console.log('PASS: autoplay blocked is not a station failure; listener resumes the same track');

const agendaHtml='<p><strong>Viernes 11 –</strong> El espectáculo Circaglia llega a la glorieta de Pío XII a las 17:00 horas.</p><p><strong>Sábado 12:</strong></p><ul><li>Desde las 12:30 horas: zambomba rociera de la Hermandad del Rocío.</li><li>14:00 horas: turronada de la Peña Curro de Utrera.</li><li>25:00 horas: hora imposible</li><li>16:00 a 17:00 horas: intervalo no aceptado</li></ul>';
const agenda=parseAgenda(agendaHtml);
assert.equal(agenda.length,3);assert.equal(agenda[0].day,'viernes 11');assert.equal(agenda[0].time,'17:00');assert.equal(agenda[1].from,true);assert.equal(agenda[2].time,'14:00');
const agendaScript=narrateStory({...newsFixture,title:'Programación de Navidad de Utrera',agenda},0);
assert.ok(agendaScript.includes('viernes 11'));assert.ok(agendaScript.includes('17:00'));assert.ok(agendaScript.includes('Utrera Digital'));assert.ok(agendaScript.includes('sábado 12'));
assert.equal(parseAgenda('<p>12:30 horas: actividad sin día</p>').length,0);
console.log('PASS: extract explicit dates and times, reject invalid/ambiguous times, attribute factual agenda in narration');

const fallbackNews={url:'https://utreraaldia.com/utrera-vive-la-navidad-del-8-al-13-de-diciembre-con-circo-zambombas-una-gymkana-una-papanoelada-y-un-tentadero-solidario/',source:'Utrera al Día',publishedAt:'2026-12-08T08:01:00Z'};
const backup=[{...fallbackNews}]; applyVerifiedAgendaBackup(backup,Date.parse('2026-12-08T10:00:00Z'));assert.equal(backup[0].agenda.length,8);
const expired=[{...fallbackNews}];applyVerifiedAgendaBackup(expired,Date.parse('2026-12-09T10:00:00Z'));assert.equal(expired[0].agenda,undefined);
console.log('PASS: checked agenda backup is bound to the exact article and Madrid publication date');

// Deterministic watchdog simulation: a stream that declares playing but never
// advances is recovered once, even if it emits no waiting/stalled event.
const fakeTimers=new Map();let timerId=0;let mono=0;
const clockModule={exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/continuousAudio.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module:clockModule,exports:clockModule.exports,Date,setTimeout:(fn,ms)=>{const id=++timerId;fakeTimers.set(id,{fn,at:mono+ms});return id;},clearTimeout:id=>fakeTimers.delete(id),setInterval,clearInterval});
function advanceClock(ms){const end=mono+ms;while(true){const next=[...fakeTimers].sort((a,b)=>a[1].at-b[1].at)[0];if(!next||next[1].at>end)break;mono=next[1].at;fakeTimers.delete(next[0]);next[1].fn();}mono=end;}
let watchdogIndex=0,watchdogErrors=0;const wdDecks=[],wdHeard=[];
const watchdog=new clockModule.exports.ContinuousAudio({peek:()=>tracks[watchdogIndex]??null,take:()=>tracks[watchdogIndex++]??null,onTrack:t=>wdHeard.push(t.id),onPlaying:()=>{},onError:()=>watchdogErrors++,onTime:()=>{},onSeek:()=>{}},()=>{const d=new MockAudio();wdDecks.push(d);return d;});
watchdog.start();advanceClock(7000);wdDecks[0].currentTime=4;wdDecks[0].dispatchEvent(new Event('timeupdate'));advanceClock(7000);assert.equal(watchdogErrors,0);advanceClock(1100);assert.equal(watchdogErrors,1);assert.deepEqual(wdHeard,['a','b']);watchdog.dispose();assert.equal(fakeTimers.size,0);
console.log('PASS: music clock watchdog detects silent stalls, resets on real progress, recovers once');

const { NEWS_INTERVAL_MS, NEWS_RECOVERY_MS, currentNewsSlot, newsSlotDue, newsFetchSlot, newsReservesVoice } = editorialModule.exports;
const quarter=Date.parse('2026-12-19T10:15:00Z'); // 11:15 Madrid
const slot=currentNewsSlot(quarter);
assert.equal(newsFetchSlot(quarter-90000,-1,-1),slot,'Prefetch');
assert.equal(newsFetchSlot(quarter+12000,-1,-1),slot,'Cold start after :15');
assert.equal(newsFetchSlot(quarter+85000,-1,-1),slot,'Late API recovery');
assert.equal(newsFetchSlot(quarter+12000,slot,-1),null,'No duplicate fetch');
assert.equal(newsSlotDue(quarter-1,slot,-1),false);
assert.equal(newsSlotDue(quarter,slot,-1),true);
assert.equal(newsSlotDue(quarter+60000,slot,-1),true,'Late voice not lost');
assert.equal(newsSlotDue(quarter+NEWS_RECOVERY_MS,slot,-1),false);
assert.equal(newsSlotDue(quarter+60000,slot,slot),false,'No duplicate on-air');
assert.equal(newsReservesVoice(quarter-64000,slot,-1,65000),true);
assert.equal(newsReservesVoice(quarter+120000,slot,-1,65000),true);
assert.equal(newsReservesVoice(quarter+120000,slot,slot,65000),false);
assert.equal(newsReservesVoice(quarter+NEWS_RECOVERY_MS,slot,-1,65000),false);
assert.match(buildLocalBulletin([],quarter).script,/no hemos encontrado nuevas noticias locales/);
const app=fs.readFileSync(new URL('../src/App.tsx',import.meta.url),'utf8');
assert.match(app,/setInterval\(\(\)=>void tick\(\),1000\)/);
assert.match(app,/emittedSlotRef.current=slot/);
assert.match(app,/setInterval\(\(\)=>\{const audio=engine.audio;if\(audio\)handleMusicTimeUpdate\(audio\);\},500\)/);
console.log('PASS: :15 recovery, prefetch, late response, no duplicate, priority, independent news and ad clocks');

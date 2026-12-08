import assert from 'node:assert/strict';
import ts from 'typescript';
import fs from 'node:fs';
import vm from 'node:vm';
import {parseFeed, deduplicate, SOURCES, madridDay} from '../functions/api/news.js';
const module = {exports:{}};
vm.runInNewContext(ts.transpileModule(fs.readFileSync(new URL('../src/lib/continuousAudio.ts',import.meta.url),'utf8'),{compilerOptions:{module:ts.ModuleKind.CommonJS,target:ts.ScriptTarget.ES2020}}).outputText,{module,exports:module.exports,Date,setTimeout,clearTimeout,setInterval,clearInterval});
const {ContinuousAudio}=module.exports;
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
const now=Date.parse('2026-12-08T12:05:00Z'); const rss=`<rss><channel><item><title>Utrera - información local</title><link>https://www.utreradigital.com/web/a/</link><description>Resumen con datos &amp; fuente.</description><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Vieja noticia</title><link>https://www.utreradigital.com/web/b/</link><description>Pasado</description><pubDate>Mon, 07 Dec 2026 10:00:00 GMT</pubDate></item><item><title>Futuro</title><link>https://www.utreradigital.com/web/c/</link><pubDate>Tue, 08 Dec 2026 20:00:00 GMT</pubDate></item><item><title>Falsa procedencia</title><link>https://example.com/</link><pubDate>Tue, 08 Dec 2026 10:00:00 GMT</pubDate></item></channel></rss>`;
const items=parseFeed(rss,SOURCES[0],now);assert.equal(items.length,1);assert.equal(items[0].summary,'Resumen con datos & fuente.');assert.equal(madridDay(Date.parse('2026-12-07T23:30:00Z')),madridDay(now));assert.equal(deduplicate([...items,...items]).length,1);console.log('PASS: Madrid day, future and stale rejection, host validation, deduplication');

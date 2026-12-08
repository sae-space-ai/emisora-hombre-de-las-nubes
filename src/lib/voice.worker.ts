/// <reference lib="webworker" />
import { TtsSession } from '@mintplex-labs/piper-tts-web';

// Single-speaker Spanish (Spain) female voice, MLS dataset CC BY 4.0.
// https://huggingface.co/rhasspy/piper-voices/tree/main/es/es_ES/mls_10246/low
const scope = self as unknown as DedicatedWorkerGlobalScope;
let session: Promise<TtsSession> | undefined;
const getSession = () => session ??= TtsSession.create({
  voiceId: 'es_ES-mls_10246-low',
  progress: p => { if (p.total > 0) scope.postMessage({type:'progress', percent: Math.round(100*p.loaded/p.total)}); },
});
let queue = Promise.resolve();
scope.onmessage = ({data}) => {
  queue = queue.then(async () => {
    try {
      const tts = await getSession();
      if (data.type === 'warm') {
        // Phonemizer assets must also work before advertising voice readiness.
        await tts.predict('Radio Hombre de las Nubes.');
        scope.postMessage({type:'ready'});
      } else if (data.type === 'synthesize') {
        const wav = await (await tts.predict(data.text)).arrayBuffer();
        scope.postMessage({type:'audio', id:data.id, wav}, [wav]);
      }
    } catch (error) {
      scope.postMessage({type:'error', id:data.id, message: error instanceof Error ? error.message : String(error)});
    }
  });
};

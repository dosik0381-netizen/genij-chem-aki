/**
 * Reads a story aloud with a Piper voice and mixes it with the music. Runs
 * apart from the page, so the page stays alive, and ends after one story,
 * which gives the memory of the model back.
 */
import { planFilm } from '../../shared/story.js';
import { mixSound, trimSilence } from './sound.js';

/** Built by scripts/build-web.js next to the page. */
const own = (name) => new URL(`../../voice/${name}`, import.meta.url).href;

self.onmessage = async ({ data }) => {
  try {
    const film = await read(data);
    self.postMessage({ film }, [film.sound.buffer]);
  } catch (error) {
    self.postMessage({ error: String(error?.stack ?? error) });
  }
};

/** @param {{model:ArrayBuffer, config:object, scenes:{title:string, sentences:string[]}[], music:boolean, slower:number}} story */
async function read({ model, config, scenes, music, slower }) {
  const sentences = scenes.flatMap((scene) => scene.sentences);
  const phonemes = await phonemesOf(sentences, config.espeak.voice);
  const ort = await import(own('ort.js'));
  // One thread: a static hosting does not send the headers that threads need.
  Object.assign(ort.env.wasm, { numThreads: 1, wasmPaths: { wasm: own('ort.wasm') } });
  const session = await ort.InferenceSession.create(model, { executionProviders: ['wasm'], graphOptimizationLevel: 'all' });
  const { noise_scale: noise, length_scale: length, noise_w: rhythm } = config.inference;
  const rate = config.audio.sample_rate;
  const spoken = [];
  for (const [index, list] of phonemes.entries()) {
    const ids = idsOf(list, config.phoneme_id_map);
    const feeds = {
      input: new ort.Tensor('int64', BigInt64Array.from(ids, BigInt), [1, ids.length]),
      input_lengths: new ort.Tensor('int64', BigInt64Array.of(BigInt(ids.length)), [1]),
      scales: new ort.Tensor('float32', Float32Array.of(noise, length * slower, rhythm), [3]),
      ...(config.num_speakers > 1 ? { sid: new ort.Tensor('int64', BigInt64Array.of(0n), [1]) } : {}),
    };
    const { output } = await session.run(feeds);
    spoken.push(trimSilence(output.data, rate));
    self.postMessage({ done: index + 1, of: sentences.length });
  }
  let next = 0;
  const plan = planFilm(scenes.map(({ title, sentences: own }) => ({ title, sentences: own.map((text) => ({ text, duration: spoken[next++].length / rate })) })));
  // The end of a story is where it becomes good.
  const turnAt = plan.scenes.length > 2 ? plan.scenes.at(-2).from : Infinity;
  const sound = mixSound({ duration: plan.duration, voice: spoken.map((samples, index) => ({ at: plan.voice[index], samples, rate })), music, turnAt });
  return { ...plan, sound };
}

/** Letters to sounds with espeak-ng. */
async function phonemesOf(sentences, language) {
  const [{ default: createPhonemizer }, wasmBinary, voiceData] = await Promise.all([
    import(own('phonemes.js')),
    file('phonemes.wasm'),
    file(`phonemes-${language}.data`),
  ]);
  const lines = [];
  const problems = [];
  const tool = await createPhonemizer({
    ...{ noInitialRun: true, wasmBinary, language },
    getPreloadedPackage: () => voiceData,
    locateFile: own,
    print: (line) => lines.push(line),
    printErr: (line) => problems.push(line),
  });
  tool.callMain(['-l', language, '--input', JSON.stringify(sentences.map((text) => ({ text }))), '--espeak_data', '/espeak-ng-data']);
  const answers = lines.filter((line) => line.startsWith('{')).map((line) => JSON.parse(line).phonemes);
  if (answers.length !== sentences.length) throw new Error(`The phonemizer gave ${answers.length} answers for ${sentences.length} sentences. ${problems.join(' ')}`);
  return answers;
}

async function file(name) {
  const response = await fetch(own(name));
  if (!response.ok) throw new Error(`${name}: HTTP ${response.status}`);
  return response.arrayBuffer();
}

/** As in Piper: begin, then every sound followed by a pause mark, then end. Unknown sounds are left out. */
function idsOf(phonemes, map) {
  const pause = map._ ?? [0];
  return [...map['^'], ...pause, ...phonemes.flatMap((sound) => (map[sound] ? [...map[sound], ...pause] : [])), ...map.$];
}

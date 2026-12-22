/** Voice input through the browser's own speech recognition, where it exists. */
import { useEffect, useRef, useState } from '../vendor/preact-hooks.js';
import { toast } from './ui/toast.js';

const Recognition = globalThis.SpeechRecognition ?? globalThis.webkitSpeechRecognition;
export const canListen = Boolean(Recognition);

const PROBLEMS = {
  'not-allowed': 'Разрешите доступ к микрофону в настройках браузера и попробуйте ещё раз.',
  'service-not-allowed': 'Этот браузер не разрешает голосовой ввод на сайтах. Можно диктовать с клавиатуры телефона.',
  'audio-capture': 'Микрофон не найден.',
  network: 'Голосовой ввод сейчас недоступен. Проверьте интернет.',
};

/**
 * @param {(spoken:string) => void} onText gets everything said since the start, again and again as it grows
 * @returns {{listening:boolean, start:() => void, stop:() => void}}
 */
export function useSpeech(onText) {
  const [listening, setListening] = useState(false);
  const recognition = useRef(null);
  const latest = useRef(onText);
  latest.current = onText;

  const stop = () => recognition.current?.stop();
  const start = () => {
    const session = new Recognition();
    session.lang = 'ru-RU';
    session.interimResults = true;
    // Phones repeat the same words when several phrases are allowed.
    session.continuous = matchMedia('(hover: hover) and (pointer: fine)').matches;
    session.onresult = (event) => latest.current([...event.results].map(([best]) => best.transcript.trim()).join(' '));
    session.onerror = ({ error }) => PROBLEMS[error] && toast({ text: PROBLEMS[error], tone: 'warning', key: 'speech' });
    session.onend = () => {
      recognition.current = null;
      setListening(false);
    };
    recognition.current = session;
    setListening(true);
    session.start();
  };
  useEffect(() => () => recognition.current?.abort(), []);
  return { listening, start, stop };
}

// Free speech-to-text using the browser's own engine (Chrome on Android/desktop, Safari on iPhone).
type SR = {
  lang: string; interimResults: boolean; continuous: boolean; maxAlternatives: number;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }> }) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void; stop(): void; abort(): void;
};

const Ctor = (): (new () => SR) | undefined =>
  (window as unknown as { SpeechRecognition?: new () => SR; webkitSpeechRecognition?: new () => SR }).SpeechRecognition ??
  (window as unknown as { webkitSpeechRecognition?: new () => SR }).webkitSpeechRecognition;

export const speechSupported = () => typeof window !== 'undefined' && Boolean(Ctor());

export type Listener = { stop(): void };

export function listen(
  lang: string,
  onText: (text: string, final: boolean) => void,
  onDone: (error?: string) => void,
): Listener | null {
  const C = Ctor();
  if (!C) return null;
  const r = new C();
  r.lang = lang;
  r.interimResults = true;
  r.continuous = true; // keep listening through short pauses; user taps Stop
  r.maxAlternatives = 1;
  let finalText = '';
  let failed: string | undefined;
  r.onresult = (e) => {
    let interim = '';
    finalText = '';
    for (let i = 0; i < e.results.length; i++) {
      const res = e.results[i];
      if (res.isFinal) finalText += res[0].transcript + ' ';
      else interim += res[0].transcript;
    }
    onText((finalText + interim).trim(), interim === '');
  };
  r.onerror = (e) => {
    failed =
      e.error === 'not-allowed' ? 'Microphone permission is blocked. Allow it in your browser settings.'
      : e.error === 'network' ? 'Voice needs internet. Check your connection.'
      : e.error === 'no-speech' ? 'Did not hear anything. Try again.'
      : e.error === 'aborted' ? undefined
      : `Voice error: ${e.error}`;
  };
  r.onend = () => onDone(failed);
  r.start();
  return { stop: () => r.stop() };
}

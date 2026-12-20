export interface TranslationResult {
  translatedText: string;
  detectedLang: string;
  targetLang: string;
  provider: 'remote' | 'local-mock';
}

const PHRASE_MAP: Array<[RegExp, string, string]> = [
  [/\bpopcorn\b/gi, 'पॉपकॉर्न', 'en'],
  [/\bmovie\b/gi, 'फ़िल्म', 'en'],
  [/\bfriends\b/gi, 'दोस्त', 'en'],
  [/\bwatch party\b/gi, 'वॉच पार्टी', 'en'],
  [/\btonight\b/gi, 'आज रात', 'en'],
  [/\bgreat\b/gi, 'शानदार', 'en'],
  [/\bhola\b/gi, 'Hello', 'es'],
  [/\bpelicula\b|\bpelícula\b/gi, 'movie', 'es'],
  [/\bnamaste\b|नमस्ते/gi, 'Hello', 'hi'],
  [/\bbonjour\b/gi, 'Hello', 'fr'],
];

export const translateProvider = {
  async translate(text: string, targetLang: 'en' | 'hi' = 'en'): Promise<TranslationResult> {
    const clean = text.trim();
    if (!clean) {
      return {
        translatedText: '',
        detectedLang: 'unknown',
        targetLang,
        provider: 'local-mock',
      };
    }

    let result = clean;
    let detected = 'en';

    if (targetLang === 'hi') {
      for (const [pattern, replacement, lang] of PHRASE_MAP) {
        if (lang === 'en') {
          result = result.replace(pattern, replacement);
        }
      }
      if (result === clean) {
        result = `[हिंदी अनुवाद] ${clean}`;
      }
    } else {
      for (const [pattern, replacement, lang] of PHRASE_MAP) {
        if (lang !== 'en' && pattern.test(result)) {
          detected = lang;
          result = result.replace(pattern, replacement);
        }
      }
      if (result === clean) {
        result = `[Translated to EN] ${clean}`;
      }
    }

    return {
      translatedText: result,
      detectedLang: detected,
      targetLang,
      provider: 'local-mock',
    };
  },
};

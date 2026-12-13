// The app used to be called SpeakUz AI and stored its data under "speakuz-*" keys.
// Copy those values to the new "cefr-edge-*" keys once, so nobody is signed out or
// loses their settings by the rename. Imported first in main.tsx so it runs before
// anything reads storage.
const RENAMED: Record<string, string> = {
  'speakuz-theme': 'cefr-edge-theme',
  'speakuz-access': 'cefr-edge-access',
  'speakuz-refresh': 'cefr-edge-refresh',
  'speakuz-prefs': 'cefr-edge-prefs',
  'speakuz-seen-level': 'cefr-edge-seen-level',
};

try {
  for (const [oldKey, newKey] of Object.entries(RENAMED)) {
    const value = localStorage.getItem(oldKey);
    if (value === null) continue;
    if (localStorage.getItem(newKey) === null) localStorage.setItem(newKey, value);
    localStorage.removeItem(oldKey);
  }
} catch {
  /* storage unavailable: nothing to migrate */
}

export {};

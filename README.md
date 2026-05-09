# 中国 Reader 📖

**Read your way into Chinese.** A mobile app that turns AI-generated stories into a tap-to-learn reading experience — with pinyin training wheels that come off as you go, stroke-order writing practice, and a spaced-repetition system that quietly tracks every character you've ever met.

Built with Expo / React Native. Runs on iOS and Android.

---

## What it does

🐉 **Read short stories sentence-by-sentence** — every word is tappable, with pinyin, English, and tap-to-pronounce TTS.

✨ **Generate your own stories and books on demand** — type "a folktale about a dumpling that runs away" and Claude writes it for you, tokenized into per-word pinyin/English. Multi-chapter books too: outline a storyboard, write chapter 1, then write the next chapter whenever you feel like it.

🔊 **Optional ElevenLabs narration** — bring your own key and any story can speak with a real voice instead of TTS.

🎴 **A reading SRS that hides pinyin as you learn** — once you've mastered every character in a word, the pinyin disappears. No flashcard chore, no separate "review session" — the reader itself becomes the deck.

✍️ **Stroke-order writing practice** — over 9,000 vendored stroke-order SVGs (from the wonderful [makemeahanzi](https://github.com/skishore/makemeahanzi)) means you can practice writing any character you've learned, fully offline.

🧠 **Two independent SRS modes: reading & writing** — because recognizing 警 and reproducing 警 from scratch are very different skills.

📈 **Daily progress charts** — words learned, chars read at L2+, chars written at L2+, all by day.

---

## Run it

```bash
npm install
npx expo start            # dev server (Expo Go or simulator)
npx expo run:ios          # native iOS build
npx expo run:android      # native Android build
```

Optional: drop a Claude API key into Settings to generate stories/books, and an ElevenLabs key for narration.

---

## How it's wired (for the curious)

- **Routing:** Expo Router (file-based, nested stacks + tabs)
- **State:** plain React Context, with everything persisted to AsyncStorage. No Redux, no Zustand, no MMKV.
- **Story generation:** two-phase — Opus writes a plain-text skeleton, then Sonnet tokenizes each sentence in parallel (with prompt caching on the tokenizer system prompt). Bounded parse-retries feed errors back into the model.
- **SRS algorithm:** lives in one tiny file (`lib/spacedRepetition.ts`). Weighted-random pick by level, with a cap on the active pool so the working set stays bounded as you accumulate L2 chars.
- **Audio:** ElevenLabs `with-timestamps` returns character-level alignment, which we walk to derive per-sentence start/end seconds. `expo-audio` does `seekTo + scheduled pause` for sentence playback.
- **Stroke-order SVGs:** vendored as static assets and registered via an auto-generated codepoint→require map. The XML is preprocessed at render time to inline `<style>` fills and bake `transform-origin` into a `transform` attribute, since `react-native-svg` honors neither.

See `CLAUDE.md` for the full architecture tour.

---

## License

This project bundles stroke-order SVGs from [skishore/makemeahanzi](https://github.com/skishore/makemeahanzi), released under the [Arphic Public License](https://en.wikipedia.org/wiki/Arphic_Public_License) (for the font data) and LGPL (for the rest).

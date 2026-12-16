# Zhongwen reader 📖

**Read your way into Chinese.** A mobile app that turns AI-generated stories into a tap-to-learn reading experience — with pinyin training wheels that come off as you go, stroke-order writing practice, and a spaced-repetition system that quietly tracks every character you've ever met.

Built with Expo / React Native. Runs on iOS and Android.

<p align="center">
  <img src="docs/screenshots/home.png" alt="Home — story and book list" width="260" />
  <img src="docs/screenshots/sentence.png" alt="Sentence reader — pinyin fading away as words are learned" width="260" />
  <img src="docs/screenshots/word_modal.png" alt="Tap-a-word popup with audio and toggle" width="260" />
</p>

---

## What it does

🐉 **Read short stories sentence-by-sentence.** Every word is tappable, with pinyin, English, and tap-to-pronounce audio. As you mark words as known, the pinyin quietly fades away — the reader itself becomes the deck.

✨ **Generate your own stories and books on demand.** Type _"a folktale about a dumpling that runs away"_ and an AI model writes it for you, tokenized into per-word pinyin/English. Multi-chapter books too: outline a storyboard, write chapter 1, then write the next chapter whenever you feel like it.

🔊 **ElevenLabs narration.** Built-in stories come with a recorded voice, and any story you create can have one too.

🌙 **Dark mode.** Follows your phone, or set it yourself.

🔑 **One key, any model.** A single [OpenRouter](https://openrouter.ai) key covers writing and narration. Good defaults are built in, and you can search and pick any model on OpenRouter.

🎴 **A reading SRS that hides pinyin as you learn.** Once you've mastered every character in a word, the pinyin disappears for that word everywhere in the app.

✍️ **Stroke-order writing practice.** Over 9,000 vendored stroke-order SVGs (from the wonderful [makemeahanzi](https://github.com/skishore/makemeahanzi)) means you can practice writing any character you've learned, fully offline.

🧠 **Two independent SRS modes: reading & writing** — because recognizing 警 and reproducing 警 from scratch are very different skills.

📈 **Daily progress charts.** Words learned, chars read at L2+, chars written at L2+, all by day.

---

## Screenshots

### Reading

<p align="center">
  <img src="docs/screenshots/sentence.png" alt="Sentence with mixed pinyin and hanzi" width="240" />
  <img src="docs/screenshots/word_modal.png" alt="Word modal" width="240" />
  <img src="docs/screenshots/word_modal_sentences.png" alt="Word modal showing every sentence the word has appeared in" width="240" />
</p>

Tap any word to see its meaning, hear it spoken, and jump back to every sentence it's appeared in across every story you've read.

### Hanzi practice (reading + writing)

<p align="center">
  <img src="docs/screenshots/hanzi.png" alt="Hanzi tab — reading and writing modes" width="260" />
  <img src="docs/screenshots/hanzi_grid.png" alt="Per-character reading + writing progress grid" width="260" />
  <img src="docs/screenshots/hanzi_writing_result.png" alt="Write practice prompt with Level 1/2/3 grading" width="260" />
</p>

Two independent SRS pools: prompt-with-character/answer-with-pinyin, and prompt-with-pinyin/answer-with-character (with stroke-order SVGs you can reveal if stuck).

### Vocab + progress

<p align="center">
  <img src="docs/screenshots/vocab.png" alt="Vocab review with All / Learning / Learned filter" width="260" />
  <img src="docs/screenshots/progress.png" alt="Daily progress charts" width="260" />
</p>

### Books

<p align="center">
  <img src="docs/screenshots/create_book.png" alt="Create a new book modal" width="260" />
  <img src="docs/screenshots/book_preview.png" alt="Book detail with chapter list" width="260" />
</p>

Books are multi-chapter narratives. Outline once, then have the model write the next chapter on demand — each chapter remembers the previous one for continuity.

---

## Run it (development)

```bash
npm install
npx expo start            # dev server (Expo Go or simulator)
npx expo run:ios          # native iOS dev build (debug)
npx expo run:android      # native Android dev build (debug)
```

Optional: add an [OpenRouter API key](https://openrouter.ai/settings/keys) in Settings to generate stories, books and narration.

---

## Build a release / run without the Metro server

The dev commands above all expect a Metro bundler running on your laptop. To run a fully self-contained build that bundles the JS into the app and works offline / off-network:

### iOS — release build on a device or simulator

```bash
# One-shot: build a Release config and install it
npx expo run:ios --configuration Release

# Or open Xcode and Archive
open ios/*.xcworkspace
# Product → Scheme → Edit Scheme → Run → Build Configuration: Release
# Product → Archive  (for an .ipa)
```

The Release scheme embeds the JS bundle (`main.jsbundle`) into the app, so nothing on your machine needs to be running.

### Android — release APK / AAB

```bash
# Android prebuild
npx expo prebuild -p android

# Install a release build straight onto a connected device:
npx expo run:android --variant release

# Or build the artifacts directly with Gradle:
cd android
./gradlew assembleRelease     # → android/app/build/outputs/apk/release/app-release.apk
./gradlew bundleRelease       # → android/app/build/outputs/bundle/release/app-release.aab  (Play Store)
```

You'll need a signing keystore configured in `android/gradle.properties` for production-distributable builds; debug-signed release builds work fine for personal sideloading.

### Cloud builds (App Store / Play Store)

```bash
npm install -g eas-cli
eas login
eas build --platform ios          # cloud-builds an .ipa
eas build --platform android      # cloud-builds an .aab
```

Configuration lives in `eas.json` and `app.json`.

---

## How it's wired (for the curious)

- **Routing:** Expo Router (file-based, nested stacks + tabs).
- **State:** plain React Context, with everything persisted to AsyncStorage. No Redux, no Zustand, no MMKV.
- **Story generation:** two-phase, through OpenRouter — the "complex task" model writes a plain-text skeleton, then the "basic task" model tokenizes each sentence in parallel. Both are configurable in Settings. Bounded parse-retries feed errors back into the model.
- **SRS algorithm:** lives in one tiny file (`lib/spacedRepetition.ts`). Weighted-random pick by level, with a cap on the active pool so the working set stays bounded as you accumulate L2 chars.
- **Audio:** ElevenLabs (through OpenRouter) returns character-level timestamps, which we walk to derive per-sentence start/end seconds. `expo-audio` does `seekTo + scheduled pause` for sentence playback.
- **Stroke-order SVGs:** vendored as static assets and registered via an auto-generated codepoint→require map. The XML is preprocessed at render time to inline `<style>` fills and bake `transform-origin` into a `transform` attribute, since `react-native-svg` honors neither.

See `CLAUDE.md` for the full architecture tour.

---

## License

The stroke-order drawings in `assets/svgs-still` come from [makemeahanzi](https://github.com/skishore/makemeahanzi). They are derived from the fonts Arphic PL KaitiM GB and Arphic PL UKai, © 1999 Arphic Technology Co., Ltd., and are distributed under the Arphic Public License, included in full as [`ARPHICPL.TXT`](assets/svgs-still/ARPHICPL.TXT).

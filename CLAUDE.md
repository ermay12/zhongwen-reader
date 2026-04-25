# ZhongguoReader

A Chinese language learning app built with Expo/React Native. Users learn by reading short stories sentence-by-sentence in pinyin, tapping words to learn them, and using text-to-speech for pronunciation.

## Architecture

- **Expo Router** (file-based routing) with a Stack navigator
- **React Context** for shared state (word tracking + story progress), both persisted via AsyncStorage
- Stories come from two sources: static JSON files imported at build time, and user-created stories generated at runtime via the Claude API and persisted to AsyncStorage

## Project Structure

```
app/
  _layout.tsx              Root layout: wraps Stack in providers (Settings, WordStore, StoryProgress, Dictionary, UserStories)
  (tabs)/
    _layout.tsx            Tab navigator: Stories, Vocab, Progress
    index.tsx              Home screen: FlatList of story cards with progress, FAB + create-story modal, delete confirmation modal
    vocab.tsx              Vocab review: learning/learned words sorted by frequency; tapping a row opens the shared WordModal
    progress.tsx           Progress stats and daily chart
  settings.tsx             Settings screen: TTS voice picker, playback rate, Claude API key (masked)
  story/[storyId].tsx      Story reader: horizontal FlatList pager, auto-TTS, word modal

components/
  StoryCard.tsx            Card for story list (title, translation, progress; optional delete button)
  SentencePage.tsx         One sentence: word tokens, translation toggle, TTS + copy buttons
  WordToken.tsx            Single word chip, color-coded by learning status
  WordModal.tsx            Tap-a-word popup: chinese, pinyin, english, TTS, stage label + back/forward stage buttons
  CharacterWritingModal.tsx Writing-practice modal: pinyin/english/TTS + swipable stroke-order gif(s) + text input; opens for writing-guided/writing-unguided words, then hands off to WordModal on submit
  TtsButton.tsx            Reusable expo-speech button

hooks/
  useWordStore.ts          Context for seen/learned word sets (AsyncStorage-backed)
  useStoryProgress.ts      Context for per-story sentence index (AsyncStorage-backed); exposes removeProgress
  useDictionary.ts         Persistent word→sentence index; updated on each sentence view; exposes purgeStory
  useUserStories.ts        Context for user-created stories (AsyncStorage-backed); merges user + static into allStories
  useSettings.ts           Context for user settings (TTS voice, playback rate, Claude API key)
  migrations.ts            One-shot storage migrations (e.g. pinyin-key → chinese-key)

lib/
  generateStory.ts         Two-phase Claude API story generation (Sonnet skeleton → parallel Haiku tokenization)

types/
  story.ts                 Word, Sentence, Story interfaces
  words.ts                 WordStatus type ('new' | 'seen' | 'learned')

constants/
  theme.ts                 Color palette (Colors object)

data/
  storyIndex.ts            Imports all story JSONs, exports stories[] and getStoryById()
  stories/                 Story JSON files + CLAUDE.md generation guide

assets/
  images/                  App icons, splash, etc.
  svgs-still/              Bundled stroke-order SVGs (vendored from skishore/makemeahanzi) + auto-generated index.ts require map
```

## Key Patterns

- **Word identity**: `word.chinese` (the Chinese character(s)) is the key for tracking words across all stories — this disambiguates homonyms that share pinyin (e.g. 书 vs 输, both `shu`). `normalizedPinyin` is retained on `Word` for search/display and for distinguishing punctuation tokens (punctuation has an empty `normalizedPinyin`).
- **Word lifecycle**: new (blue) → seen (yellow, on first tap) → learned (no highlight) → char-only (displayed as Chinese with yellow highlight, pinyin dropped) → writing (red font; tapping opens the character-writing modal, gif hidden behind a "Reveal stroke order" button) → mastered (displayed as Chinese, no highlight). Users advance/retreat stages via the word modal's stage buttons. Clicking "Start writing practice" on a `char-only` word both advances the stage and opens the writing modal in one step. Tapping the Chinese character at the top of the word modal also opens the writing practice modal (without advancing the stage). Advanced-stage words remain in `learnedWordsSet` so they still count toward `learnedCount`. Legacy values `writing-guided`/`writing-unguided` in `@zhongguo/wordStages` are migrated to `writing` on first load.
- **Persistence keys**: `@zhongguo/seenWords`, `@zhongguo/learnedWords` (JSON arrays of chinese-character keys), `@zhongguo/wordStages` (JSON object mapping chinese → advanced stage: writing-guided | writing-unguided | char-only | mastered), `@zhongguo/storyProgress` (JSON object mapping storyId -> sentence index), `@zhongguo/dictionary/{chinese}` (per-word JSON mapping storyId -> sentence index array), `@zhongguo/dictionaryMigrated` (dictionary backfill flag), `@zhongguo/chineseKeyMigrated` (chinese-key migration flag), `@zhongguo/userStoryIds` (array of user-created story IDs, newest first), `@zhongguo/userStory/{id}` (full Story JSON for each user story), `@zhongguo/settings` (includes `claudeApiKey`).
- **Chinese-key migration** (`hooks/migrations.ts`): Runs once on app start before either store loads. For every legacy pinyin-keyed entry (seen/learned arrays and `dictionary/{pinyin}` entries), it picks the most common `chinese` character observed in that pinyin's dictionary entries (falling back to scanning all stories) and rewrites storage under the chinese key. Collisions are merged. Guarded by `@zhongguo/chineseKeyMigrated`.
- **Stroke-order SVGs**: `CharacterWritingModal` renders bundled stroke-order SVGs from `assets/svgs-still/{codepoint-decimal}-still.svg` (vendored from [makemeahanzi](https://github.com/skishore/makemeahanzi)) — one per codepoint in `word.chinese`. SVGs are registered via `Asset.fromModule(strokeOrderSvgs[codepoint])` (the map lives in `assets/svgs-still/index.ts`, auto-generated — see the header comment there for the regen command) and rendered with `SvgUri` from `react-native-svg`; `metro.config.js` adds `svg` to `assetExts` so each file is bundled as an asset instead of inlined into JS. Missing codepoints fall back to rendering the character as plain text. Works fully offline. Multi-character words use a horizontal paging FlatList to swipe between SVGs. The SVG starts hidden behind a "Reveal stroke order" button; once revealed, the pinyin/english/TTS header collapses. The modal also listens for `Keyboard` events: when the keyboard is up, the card anchors to the top of the screen (respecting `useSafeAreaInsets()`) and the SVG shrinks (~140px), so the text input isn't covered. Submit requires an exact match of `word.chinese`.
- **Writing-practice gate**: In the story reader, once the user has been on the current sentence for 5s (`WRITING_GATE_DELAY_MS`), any `writing`-stage words in that sentence must be practiced before the user can swipe or slider-jump forward. Practice state is per-sentence-visit: `sentencePracticed: Set<chinese>` lives in the story screen and resets every time `currentPage` changes, so quickly swiping through doesn't count and revisiting a sentence requires re-practicing its words. Practiced words render black (instead of red) until the user leaves that sentence. The "Practice writing … to continue" banner stays hidden until the user actually tries to move forward — a forward swipe that snaps back or a forward slider jump that is rejected sets `showLockBanner`, which resets on sentence change.
- **TTS**: `expo-speech` with `language: 'zh-CN'`. Auto-plays on sentence swipe and word tap. Uses Chinese characters (not pinyin) for accurate pronunciation.
- **Clipboard**: `expo-clipboard` powers the copy-sentence button on each `SentencePage`; it briefly swaps to a checkmark on success.
- **Story paging**: Horizontal `FlatList` with `pagingEnabled` (not react-native-pager-view, for web compatibility).
- **Vocab review**: Segmented "Learning" / "Learned" filter at the top plus a search field. "Learning" = seen-but-not-learned; "Learned" = marked as known. Entries come from the dictionary, sorted by frequency. Each row shows chinese, pinyin, english, the ×count of indexed occurrences, and a stage badge (`STAGE_LABEL` exported from `WordModal.tsx`). Tapping a row opens the shared `WordModal` — the same modal used from the story reader — which handles TTS, stage transitions (learning ↔ learned ↔ writing ↔ char-only ↔ mastered), and in-sentence examples. `CharacterWritingModal` only opens if the user advances a word into the writing stage from inside `WordModal`; on submit it hands back to `WordModal`. A story is "finished" when progress >= last sentence index.
- **Dictionary**: A persistent index mapping each chinese-character key to the sentences it appears in (by storyId + sentence index). Updated incrementally each time a sentence is viewed. On first launch, a migration backfills from all completed stories. The vocab page uses this for fast lookups instead of scanning all stories. `purgeStory(storyId)` strips a storyId from every entry and deletes empty entries (called on user-story delete).
- **User stories**: Users can create stories at runtime via the FAB on the home screen. The create modal takes a free-form description, calls `lib/generateStory.ts` with the stored Claude API key (from Settings), and shows live progress — "Writing the story…" during the Sonnet skeleton phase, then "Tokenizing sentences (N/M)…" while Haiku tokenizes each sentence in parallel. On success the story is prepended to `userStories`, persisted under `@zhongguo/userStory/{id}`, and appears at the top of the home list. `allStories` from `useUserStories` = user stories first, then static stories; all screens that previously imported `getStoryById` from `data/storyIndex.ts` now use the hook version so they see user stories too. Deletion (trash icon on user-story cards, with confirmation modal) removes the story JSON, clears its `storyProgress` entry, and calls `dictionary.purgeStory(id)` so vocab and sentence lookups stay clean.
- **Story generation** (`lib/generateStory.ts`): Two-phase pipeline calling the Anthropic API directly from the app via fetch with `anthropic-dangerous-direct-browser-access: true`. Phase 1 uses `claude-sonnet-4-6` to produce a **plain-text** skeleton — `Title: …` / `Translation: …` header, then alternating Chinese/English lines separated by blank lines. This avoids JSON-escaping fragility for the creative call. A lenient parser validates CJK vs. ASCII per line. Phase 2 uses `claude-haiku-4-5-20251001` with a long cached system prompt (`cache_control: { type: 'ephemeral' }`) to tokenize each sentence into `Word[]` (chinese, displayPinyin, normalizedPinyin, english) in parallel with a concurrency limit of 4. Both phases use **bounded parse-retries** that feed the prior bad response and the parse error back to the model: skeleton up to 2 attempts total, each sentence up to 3. The user specifies target sentence count in the create modal (5–100, default 25). IDs are `user-{slug}-{timestamp-random}`. The API key lives in settings only (never committed); the user sets it in Settings where the field is masked by default with an eye-toggle.

## Adding Stories

Two options:
- **Static stories** (shipped with the app): see `data/stories/CLAUDE.md` for the full JSON schema and formatting guide. After creating a new JSON file, register it in `data/storyIndex.ts`.
- **User-generated stories** (at runtime): tap the `+` FAB on the home screen, enter a description, and let `lib/generateStory.ts` produce the JSON via the Claude API. Requires a Claude API key in Settings.

## Running

```
npx expo start          # Dev server
npx expo run:android    # Native Android build
npx expo run:ios        # Native iOS build
eas build               # Cloud build (requires eas-cli)
```

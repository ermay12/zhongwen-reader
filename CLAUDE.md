# ZhongguoReader

A Chinese language learning app built with Expo/React Native. Users learn by reading short stories sentence-by-sentence in pinyin, tapping words to learn them, and using text-to-speech for pronunciation.

## Architecture

- **Expo Router** (file-based routing) with a Stack navigator
- **React Context** for shared state (word tracking + story progress), both persisted via AsyncStorage
- Stories are static JSON files imported at build time

## Project Structure

```
app/
  _layout.tsx              Root layout: wraps Stack in providers (Settings, WordStore, StoryProgress, Dictionary)
  (tabs)/
    _layout.tsx            Tab navigator: Stories, Vocab, Progress
    index.tsx              Home screen: FlatList of story cards with progress
    vocab.tsx              Vocab review: learning words sorted by frequency, expandable sentences
    progress.tsx           Progress stats and daily chart
  story/[storyId].tsx      Story reader: horizontal FlatList pager, auto-TTS, word modal

components/
  StoryCard.tsx            Card for story list (title, translation, progress)
  SentencePage.tsx         One sentence: word tokens, translation toggle, TTS + copy buttons
  WordToken.tsx            Single word chip, color-coded by learning status
  WordModal.tsx            Tap-a-word popup: chinese, pinyin, english, TTS, learn/unlearn
  TtsButton.tsx            Reusable expo-speech button

hooks/
  useWordStore.ts          Context for seen/learned word sets (AsyncStorage-backed)
  useStoryProgress.ts      Context for per-story sentence index (AsyncStorage-backed)
  useDictionary.ts         Persistent word→sentence index; updated on each sentence view
  migrations.ts            One-shot storage migrations (e.g. pinyin-key → chinese-key)

types/
  story.ts                 Word, Sentence, Story interfaces
  words.ts                 WordStatus type ('new' | 'seen' | 'learned')

constants/
  theme.ts                 Color palette (Colors object)

data/
  storyIndex.ts            Imports all story JSONs, exports stories[] and getStoryById()
  stories/                 Story JSON files + CLAUDE.md generation guide
```

## Key Patterns

- **Word identity**: `word.chinese` (the Chinese character(s)) is the key for tracking words across all stories — this disambiguates homonyms that share pinyin (e.g. 书 vs 输, both `shu`). `normalizedPinyin` is retained on `Word` for search/display and for distinguishing punctuation tokens (punctuation has an empty `normalizedPinyin`).
- **Word lifecycle**: new (blue) -> seen (yellow, on first tap) -> learned (no highlight, via "I know this word"). Learned words can be reverted to seen via "Still learning".
- **Persistence keys**: `@zhongguo/seenWords`, `@zhongguo/learnedWords` (JSON arrays of chinese-character keys), `@zhongguo/storyProgress` (JSON object mapping storyId -> sentence index), `@zhongguo/dictionary/{chinese}` (per-word JSON mapping storyId -> sentence index array), `@zhongguo/dictionaryMigrated` (dictionary backfill flag), `@zhongguo/chineseKeyMigrated` (chinese-key migration flag).
- **Chinese-key migration** (`hooks/migrations.ts`): Runs once on app start before either store loads. For every legacy pinyin-keyed entry (seen/learned arrays and `dictionary/{pinyin}` entries), it picks the most common `chinese` character observed in that pinyin's dictionary entries (falling back to scanning all stories) and rewrites storage under the chinese key. Collisions are merged. Guarded by `@zhongguo/chineseKeyMigrated`.
- **TTS**: `expo-speech` with `language: 'zh-CN'`. Auto-plays on sentence swipe and word tap. Uses Chinese characters (not pinyin) for accurate pronunciation.
- **Clipboard**: `expo-clipboard` powers the copy-sentence button on each `SentencePage`; it briefly swaps to a checkmark on success.
- **Story paging**: Horizontal `FlatList` with `pagingEnabled` (not react-native-pager-view, for web compatibility).
- **Vocab review**: Segmented "Learning" / "Learned" filter at the top. "Learning" = seen-but-not-learned; "Learned" = marked as known. Both come from finished stories, sorted by frequency. Tapping a word expands to show all sentences it appears in, with highlighted pinyin, translations, and TTS. The per-row action icon marks a learning word as learned (with confirmation), or reverts a learned word to still-learning. A story is "finished" when progress >= last sentence index.
- **Dictionary**: A persistent index mapping each chinese-character key to the sentences it appears in (by storyId + sentence index). Updated incrementally each time a sentence is viewed. On first launch, a migration backfills from all completed stories. The vocab page uses this for fast lookups instead of scanning all stories.

## Adding Stories

See `data/stories/CLAUDE.md` for the full story JSON schema and formatting guide. After creating a new JSON file, register it in `data/storyIndex.ts`.

## Running

```
npx expo start          # Dev server
npx expo run:android    # Native Android build
npx expo run:ios        # Native iOS build
eas build               # Cloud build (requires eas-cli)
```

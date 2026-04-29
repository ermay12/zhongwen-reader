# ZhongguoReader

A Chinese language learning app built with Expo/React Native. Users learn by reading short stories sentence-by-sentence in pinyin, tapping words to learn them, and using text-to-speech for pronunciation.

## Architecture

- **Expo Router** (file-based routing) with a Stack navigator
- **React Context** for shared state (word tracking + story progress), both persisted via AsyncStorage
- Stories come from two sources: static JSON files imported at build time, and user-created stories generated at runtime via the Claude API and persisted to AsyncStorage

## Project Structure

```
app/
  _layout.tsx              Root layout: wraps Stack in providers (Settings, WordStore, StoryProgress, Dictionary, StoryAudio, UserStories, UserBooks)
  (tabs)/
    _layout.tsx            Tab navigator: Stories, Vocab, Progress
    index.tsx              Home screen: SectionList (sections built by `lib/homeSections.ts`) + visibility state for the FAB and four modals. Business logic lives in the per-feature components below.
    vocab.tsx              Vocab review: learning/learned words sorted by frequency; tapping a row opens the shared WordModal
    progress.tsx           Progress stats and daily chart
  settings.tsx             Settings screen: TTS voice picker, playback rate, Claude API key (masked), ElevenLabs API key (masked) + voice ID
  story/[storyId].tsx      Story reader: horizontal FlatList pager, sentence playback via useSentencePlayback (ElevenLabs audio when present, else TTS), word modal, header button to generate ElevenLabs audio
  book/[bookId].tsx        Book detail screen: title, premise, per-chapter cards (read / continue reading / write next / locked) + inline chapter generation via useBookFlow + per-chapter "Generate audio" button + "Generate audio with new chapters" toggle

components/
  StoryCard.tsx            Card for story list (title, translation, progress; optional delete button)
  BookCard.tsx             Card for book entries on the home list (chapter status, optional delete button)
  SentencePage.tsx         One sentence: word tokens, translation toggle, TTS + copy buttons
  WordToken.tsx            Single word chip, color-coded by learning status
  WordModal.tsx            Tap-a-word popup: chinese, pinyin, english, TTS, stage label + back/forward stage buttons
  CharacterWritingModal.tsx Writing-practice modal: pinyin/english/TTS + swipable stroke-order gif(s) + text input; opens for writing-guided/writing-unguided words, then hands off to WordModal on submit
  TtsButton.tsx            Reusable expo-speech button
  ModalCard.tsx            Shared modal shell (backdrop, centered card, header with close button) used by the home-screen feature modals
  sharedModalStyles.ts     Shared form/button/text styles for the home-screen modals (textInput, lengthRow, primaryButton, etc.)
  CreateMenuFab.tsx        Speed-dial FAB on the home screen: Create a story / Create a book
  CreateStoryModal.tsx     "Create a story" modal — owns its form state and the two-phase generation flow
  CreateBookModal.tsx      "Create a book" modal — collects description + chapter count + sentences/chapter, delegates to useBookFlow.startBook (writes storyboard + chapter 1)
  BookFlowProgress.tsx     Tiny shared component that renders the storyboard / chapter / tokenize phases of a BookFlowState

hooks/
  useWordStore.ts          Context for seen/learned word sets (AsyncStorage-backed)
  useStoryProgress.ts      Context for per-story sentence index (AsyncStorage-backed); exposes removeProgress
  useDictionary.ts         Persistent word→sentence index; updated on each sentence view; exposes purgeStory
  useUserStories.ts        Context for user-created stories (AsyncStorage-backed); merges user + static into allStories. Cascades audio cleanup on delete via useStoryAudio.removeAudio.
  useUserBooks.ts          Context for user-created books (AsyncStorage-backed); each book has chapters[] (storyboard) and chapterStoryIds[] (pointers to chapter stories)
  useBookFlow.ts           Local hook (not a context) that owns the BookFlowState machine and exposes startBook / continueBook actions. Both accept an optional `withAudio` flag that, when set (and an ElevenLabs key is configured), generates ElevenLabs audio for the new chapter as a final phase. Used independently by CreateBookModal (which calls startBook) and the book detail screen (which calls continueBook for inline chapter generation).
  useSettings.ts           Context for user settings (TTS voice, playback rate, Claude API key, ElevenLabs API key, ElevenLabs voice ID)
  useStoryAudio.ts         Context that maps storyId → StoryAudio (audioPath + per-sentence timestamps), backed by AsyncStorage and the on-disk mp3. Exposes hasAudio / getAudio / setAudio / removeAudio. Works for static, user, and chapter stories.
  useSentencePlayback.ts   Local hook taking (storyId, sentences). Exposes play(index) / stop(). Plays the corresponding ElevenLabs sentence range via expo-audio (seekTo + scheduled pause) when StoryAudio exists; falls back to Speech.speak otherwise. Word-level taps still use Speech.speak directly elsewhere.

lib/
  generateStory.ts         Two-phase Claude API story generation (Sonnet skeleton → parallel Haiku tokenization). Also exports the shared primitives `runSkeletonRequest`, `tokenizeSkeleton`, `callWithParseRetry`, `makeStoryId` consumed by generateBook.ts.
  generateBook.ts          Storyboard outlining + per-chapter generation. Reuses the skeleton/tokenize phases from generateStory.ts.
  generateAudio.ts         ElevenLabs `with-timestamps` text-to-speech. Sends the full story text in one call (sentences joined with `\n`), parses the character-level alignment to derive per-sentence start/end seconds, writes the mp3 to `${doc}/audio/{storyId}.mp3` via expo-file-system, returns a StoryAudio record. Also exports deleteAudioFile / getAudioFileUri.
  homeSections.ts          Pure helpers for the home screen: `getStoryStatus` / `getBookStatus` (rank: in-progress / not-started / completed) and `buildHomeSections` (groups books and stories into the four labeled sections).

types/
  story.ts                 Word, Sentence, Story interfaces
  book.ts                  Book + ChapterSummary interfaces (storyboard + chapterStoryIds)
  words.ts                 WordStatus type ('new' | 'seen' | 'learned')
  audio.ts                 StoryAudio + SentenceAudioRange interfaces (audio path, duration, per-sentence timestamps)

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
- **Word lifecycle**: new (blue) → seen (yellow, on first tap) → learned (no highlight) → char-only (displayed as Chinese with yellow highlight, pinyin dropped) → writing (red font; tapping opens the character-writing modal, gif hidden behind a "Reveal stroke order" button) → mastered (displayed as Chinese, no highlight). Users advance/retreat stages via the word modal's stage buttons. Clicking "Start writing practice" on a `char-only` word both advances the stage and opens the writing modal in one step. Tapping the Chinese character at the top of the word modal also opens the writing practice modal (without advancing the stage). Advanced-stage words remain in `learnedWordsSet` so they still count toward `learnedCount`.
- **Persistence keys**: `@zhongguo/seenWords`, `@zhongguo/learnedWords` (JSON arrays of chinese-character keys), `@zhongguo/wordStages` (JSON object mapping chinese → advanced stage: writing | char-only | mastered), `@zhongguo/storyProgress` (JSON object mapping storyId -> sentence index), `@zhongguo/dictionary/{chinese}` (per-word JSON mapping storyId -> sentence index array), `@zhongguo/userStoryIds` (array of user-created story IDs, newest first), `@zhongguo/userStory/{id}` (full Story JSON for each user story), `@zhongguo/userBookIds` (array of user-created book IDs, newest first), `@zhongguo/userBook/{id}` (full Book JSON; book.chapterStoryIds[] points at user-story IDs persisted under `@zhongguo/userStory/{id}`), `@zhongguo/storyAudioIds` (array of storyIds that have ElevenLabs audio), `@zhongguo/storyAudio/{id}` (StoryAudio JSON; the mp3 file lives at `${doc}/audio/{id}.mp3`), `@zhongguo/settings` (includes `claudeApiKey`, `elevenLabsApiKey`, `elevenLabsVoiceId`).
- **Stroke-order SVGs**: `CharacterWritingModal` renders bundled stroke-order SVGs from `assets/svgs-still/{codepoint-decimal}-still.svg` (vendored from [makemeahanzi](https://github.com/skishore/makemeahanzi)) — one per codepoint in `word.chinese`. SVGs are registered via `Asset.fromModule(strokeOrderSvgs[codepoint])` (the map lives in `assets/svgs-still/index.ts`, auto-generated — see the header comment there for the regen command) and rendered with `SvgUri` from `react-native-svg`; `metro.config.js` adds `svg` to `assetExts` so each file is bundled as an asset instead of inlined into JS. Missing codepoints fall back to rendering the character as plain text. Works fully offline. Multi-character words use a horizontal paging FlatList to swipe between SVGs. The SVG starts hidden behind a "Reveal stroke order" button; once revealed, the pinyin/english/TTS header collapses. The modal also listens for `Keyboard` events: when the keyboard is up, the card anchors to the top of the screen (respecting `useSafeAreaInsets()`) and the SVG shrinks (~140px), so the text input isn't covered. Submit requires an exact match of `word.chinese`.
- **Writing-practice gate**: In the story reader, once the user has been on the current sentence for 5s (`WRITING_GATE_DELAY_MS`), any `writing`-stage words in that sentence must be practiced before the user can swipe or slider-jump forward. Practice state is per-sentence-visit: `sentencePracticed: Set<chinese>` lives in the story screen and resets every time `currentPage` changes, so quickly swiping through doesn't count and revisiting a sentence requires re-practicing its words. Practiced words render black (instead of red) until the user leaves that sentence. The "Practice writing … to continue" banner stays hidden until the user actually tries to move forward — a forward swipe that snaps back or a forward slider jump that is rejected sets `showLockBanner`, which resets on sentence change.
- **TTS**: `expo-speech` with `language: 'zh-CN'`. Auto-plays on sentence swipe and word tap. Uses Chinese characters (not pinyin) for accurate pronunciation. Sentence-level playback (auto-play on swipe + the speaker button on `SentencePage`) is routed through `useSentencePlayback` so it transparently uses ElevenLabs audio when present; word-level playback stays on `Speech.speak` regardless.
- **ElevenLabs audio**: A story or chapter can optionally have an mp3 generated by ElevenLabs that powers sentence playback in the reader. Generation calls `/v1/text-to-speech/{voice}/with-timestamps` with the full story text (all `chineseText` joined by `\n`) so the model has full context, then walks the returned `alignment.characters` (which must equal the input length character-for-character — otherwise we throw) to extract per-sentence `{startSeconds, endSeconds}`. The mp3 is written to `${doc}/audio/{storyId}.mp3`; the metadata (path + per-sentence timestamps + voice id) is persisted under `@zhongguo/storyAudio/{id}`. Playback uses `expo-audio`'s `useAudioPlayer` with `seekTo(start) + play()` and a scheduled `pause()` at `(end - start) * 1000 + 80ms` (small tail buffer). Word-level taps still use device TTS unchanged. The keyed-by-storyId design means audio works uniformly for static stories, user stories, and book chapters. Audio can be added during creation (toggle on `CreateStoryModal` / `CreateBookModal`) or after the fact (header button on the story reader; per-chapter "Generate audio" button on the book detail screen). Deleting a user story cascades through `useStoryAudio.removeAudio` which deletes both the AsyncStorage entry and the mp3 file. The default voice id is Siqi Liu (`W8lBaQb9YIoddhxfQNLP`); model is `eleven_multilingual_v2`.
- **Clipboard**: `expo-clipboard` powers the copy-sentence button on each `SentencePage`; it briefly swaps to a checkmark on success.
- **Story paging**: Horizontal `FlatList` with `pagingEnabled` (not react-native-pager-view, for web compatibility).
- **Vocab review**: Segmented "Learning" / "Learned" filter at the top plus a search field. "Learning" = seen-but-not-learned; "Learned" = marked as known. Entries come from the dictionary, sorted by frequency. Each row shows chinese, pinyin, english, the ×count of indexed occurrences, and a stage badge (`STAGE_LABEL` exported from `WordModal.tsx`). Tapping a row opens the shared `WordModal` — the same modal used from the story reader — which handles TTS, stage transitions (learning ↔ learned ↔ writing ↔ char-only ↔ mastered), and in-sentence examples. `CharacterWritingModal` only opens if the user advances a word into the writing stage from inside `WordModal`; on submit it hands back to `WordModal`. A story is "finished" when progress >= last sentence index.
- **Dictionary**: A persistent index mapping each chinese-character key to the sentences it appears in (by storyId + sentence index). Updated incrementally each time a sentence is viewed. The vocab page uses this for fast lookups instead of scanning all stories. `purgeStory(storyId)` strips a storyId from every entry and deletes empty entries (called on user-story delete).
- **User stories**: Users can create stories at runtime via the FAB on the home screen. The create modal takes a free-form description, calls `lib/generateStory.ts` with the stored Claude API key (from Settings), and shows live progress — "Writing the story…" during the Sonnet skeleton phase, then "Tokenizing sentences (N/M)…" while Haiku tokenizes each sentence in parallel. On success the story is prepended to `userStories`, persisted under `@zhongguo/userStory/{id}`, and appears at the top of the home list. `allStories` from `useUserStories` = user stories first, then static stories; all screens that previously imported `getStoryById` from `data/storyIndex.ts` now use the hook version so they see user stories too. Deletion (trash icon on user-story cards, with confirmation modal) removes the story JSON, clears its `storyProgress` entry, and calls `dictionary.purgeStory(id)` so vocab and sentence lookups stay clean.
- **Story generation** (`lib/generateStory.ts`): Two-phase pipeline calling the Anthropic API directly from the app via fetch with `anthropic-dangerous-direct-browser-access: true`. Phase 1 uses `claude-sonnet-4-6` to produce a **plain-text** skeleton — `Title: …` / `Translation: …` header, then alternating Chinese/English lines separated by blank lines. This avoids JSON-escaping fragility for the creative call. A lenient parser validates CJK vs. ASCII per line. Phase 2 uses `claude-haiku-4-5-20251001` with a long cached system prompt (`cache_control: { type: 'ephemeral' }`) to tokenize each sentence into `Word[]` (chinese, displayPinyin, normalizedPinyin, english) in parallel with a concurrency limit of 4. Both phases use **bounded parse-retries** that feed the prior bad response and the parse error back to the model: skeleton up to 2 attempts total, each sentence up to 3. The user specifies target sentence count in the create modal (5–100, default 25). IDs are `user-{slug}-{timestamp-random}`. The API key lives in settings only (never committed); the user sets it in Settings where the field is masked by default with an eye-toggle.
- **Books** (`lib/generateBook.ts`, `useUserBooks`): A book is a multi-chapter narrative whose chapters are stored as ordinary user stories. `generateStoryboard` calls Sonnet for a labeled plain-text storyboard (book title + per-chapter title/translation/summary) which becomes a `Book` record with empty `chapterStoryIds`. `generateChapter(book, chapterIndex, prevChapterStory)` reuses `runSkeletonRequest` + `tokenizeSkeleton` from generateStory.ts; the skeleton prompt embeds the full storyboard and the previous chapter's full Chinese+English text (only the *immediately preceding* chapter, not all prior chapters) so the model maintains continuity. The chapter Story is saved via `addUserStory` and its ID is appended to `book.chapterStoryIds` via `appendChapterId`. Chapter `Story.titleTranslation` is prefixed with the book title (e.g. *"Adventure: Ch. 3 — The River"*) so the chapter reader header still reads sensibly even though chapters no longer appear standalone on the home list.
- **Home list consolidation**: The home screen uses a `SectionList` whose sections are built by `lib/homeSections.ts`. Items are `{kind:'book', book, status}` for every user book and `{kind:'story', story, status}` for every story whose ID is *not* in any `book.chapterStoryIds` — chapters never appear standalone; the user navigates `home → BookCard → book detail screen → chapter`. Sections, in order: **Continue Reading** (any in-progress item, books and stories mixed), **User Generated Books**, **User Generated Stories**, **Beginner Stories**. Empty sections are dropped. When only one section remains, its header is hidden and a single "Choose a story" header is shown at the top instead. Items in Continue Reading are intentionally duplicated in their category section. Within every section, sort rank is in-progress (0) → not-started (1) → completed (2). For a book, "completed" means every planned chapter is written *and* the last chapter is fully read.
- **Book detail screen** (`app/book/[bookId].tsx`): Wrapped in `SafeAreaView edges={['bottom']}` so Android nav buttons don't overlap the bottom of the chapter list. Lists every chapter from `book.chapters` (the storyboard). Each chapter card shows its English + pinyin title and a "Dì N Zhāng (Chapter N)" header (numberPinyin helper supports 1–99); chapter summaries are intentionally hidden — they live in the storyboard data but aren't shown so the chapter list stays compact. State per chapter: written + completed reading (checkmark, "Re-read"), written + in-progress reading (red dot, "Continue reading · N/M"), written + unread ("Read chapter"), next-unwritten ("Write this chapter" → `useBookFlow.continueBook`), or locked ("Write the previous chapter first"). The inline write flow shares the same `BookFlowProgress` UI used in the modal. `useBookFlow.reset()` runs on screen unmount so re-entry doesn't show stale success/error text.
- **Book deletion**: Deleting a book from the home list cascades through both stores. The home screen calls `useUserBooks.removeBook(id)` (which returns the deleted chapter IDs) and then loops `useUserStories.removeUserStory(sid)` for each — that triggers the existing per-story dictionary cleanup. The cascade is orchestrated at the screen level rather than inside `useUserBooks` so the storage hooks stay decoupled.
- **Speed-dial FAB**: `CreateMenuFab` expands on tap into two labeled actions: "Create a story" and "Create a book" (description + chapter count 5–30, default 10 + sentences/chapter 50–500, default 200; generates storyboard then chapter 1). The "+" icon flips to "×" while open; tapping the backdrop closes the menu. Continuing an existing book happens from the book detail screen, not the FAB.
- **Home-screen modals**: Each feature modal lives in its own component (`CreateStoryModal`, `CreateBookModal`) and is wrapped by `ModalCard` (shared backdrop + centered card + header + close button). `CreateBookModal` calls `useBookFlow().startBook`; the book detail screen calls `useBookFlow().continueBook` for inline chapter writes. Each consumer gets its own `useBookFlow` instance — only one is active at a time, so they don't need to share state. The hook orchestrates `generateStoryboard` / `generateChapter` and persists results via `useUserBooks` + `useUserStories`. State machine: `idle → storyboard → chapter (with optional tokenize sub-progress) → success | error`, rendered by `BookFlowProgress`. The home screen itself only holds modal-visibility flags and pending-delete state.

## Adding Stories

Three options:
- **Static stories** (shipped with the app): see `data/stories/CLAUDE.md` for the full JSON schema and formatting guide. After creating a new JSON file, register it in `data/storyIndex.ts`.
- **User-generated stories** (at runtime): tap the `+` FAB → "Create a story", enter a description, and let `lib/generateStory.ts` produce the JSON via the Claude API. Requires a Claude API key in Settings.
- **User-generated books** (at runtime): tap the `+` FAB → "Create a book" to outline a storyboard and write chapter 1. Each chapter persists as a normal user story; the book's `chapterStoryIds` keeps them ordered. Books appear as a single `BookCard` entry on the home list — tap to open the book detail screen, where you can read any written chapter or write the next one inline.

## Running

```
npx expo start          # Dev server
npx expo run:android    # Native Android build
npx expo run:ios        # Native iOS build
eas build               # Cloud build (requires eas-cli)
```

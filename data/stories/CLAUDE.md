# Story Generation Guide

This directory contains story JSON files for the ZhongguoReader app — a Chinese language learning app where users read stories sentence-by-sentence in pinyin.

## Adding a New Story

### 1. Create the JSON file

Create `<story-id>.json` in this directory. The `id` should be a kebab-case slug (e.g., `the-tortoise-and-the-hare`).

### 2. Register it in storyIndex.ts

Add an import and entry in `/data/storyIndex.ts`:

```typescript
import newStory from './stories/new-story.json';

// Add to the stories array:
export const stories: Story[] = [
  // ...existing stories,
  newStory as Story,
];
```

## JSON Schema

```jsonc
{
  "id": "story-slug",              // kebab-case, matches filename
  "title": "Gùshi Míng",           // Title in pinyin with tone marks
  "titleTranslation": "Story Name", // English title
  "sentences": [
    {
      "chineseText": "中文句子。",           // Full sentence in Chinese characters (used for TTS)
      "englishTranslation": "Chinese sentence.", // Natural English translation
      "words": [
        {
          "displayPinyin": "Zhōngwén ",      // Pinyin as displayed to user (see rules below)
          "normalizedPinyin": "zhōngwén",     // Lowercase, no spaces, no punctuation
          "english": "Chinese language",       // Contextual English meaning
          "chinese": "中文"                    // Chinese characters for this word (used for TTS)
        }
      ]
    }
  ]
}
```

## Word Formatting Rules

### displayPinyin
This is exactly what the user sees. The concatenation of all `displayPinyin` values in a sentence must produce a properly spaced, readable pinyin sentence.

- **Include tone marks**: Use proper Unicode tone marks (ā á ǎ à, ē é ě è, ī í ǐ ì, ō ó ǒ ò, ū ú ǔ ù, ǖ ǘ ǚ ǜ).
- **Capitalize** the first word of each sentence.
- **Trailing space**: Add a trailing space after each word that should be visually separated from the next. Do NOT add a trailing space before punctuation.
- **Punctuation tokens**: Chinese punctuation (，。！？) gets its own word entry with empty `normalizedPinyin`.

Examples:
```
"Tāmen "  — trailing space, capitalized (sentence start)
"zhǎng dà " — multi-syllable word with internal space, trailing space
"le"      — no trailing space (punctuation follows)
"，"      — punctuation token, no space
"。"      — sentence-ending punctuation
```

### normalizedPinyin
This is the dictionary key used to track word learning status across the entire app. Words with the same `normalizedPinyin` are treated as the same word.

- Lowercase, with tone marks preserved
- No spaces, no punctuation
- Multi-syllable words are joined: `zhǎngdà` (not `zhǎng dà`)
- Punctuation tokens use `""` (empty string)
- **Be consistent**: the same Chinese word must always use the same `normalizedPinyin` across all stories

### english
A short contextual translation of the word as it is used in this specific sentence. Keep it concise (1-4 words). For grammar particles, use parenthetical descriptions:

- `"(completed action)"` for 了 as aspect marker
- `"(measure word)"` or `"(measure word for animals)"` for measure words
- `"(possessive particle)"` for 的

### chinese
The Chinese characters for this word. Used for per-word text-to-speech. Must exactly correspond to the segment of `chineseText` this word represents.

## Punctuation Handling

Punctuation gets its own word entry:

```json
{ "displayPinyin": "，", "normalizedPinyin": "", "english": ",", "chinese": "，" }
{ "displayPinyin": "。", "normalizedPinyin": "", "english": ".", "chinese": "。" }
{ "displayPinyin": "！", "normalizedPinyin": "", "english": "!", "chinese": "！" }
{ "displayPinyin": "？", "normalizedPinyin": "", "english": "?", "chinese": "？" }
```

Use Chinese full-width punctuation (，。！？：) not ASCII punctuation in `chineseText` and `chinese` fields.

### Quoted speech

For quoted speech, use Unicode smart quotes (U+201C `"` and U+201D `"`), **never** ASCII `"` inside JSON string values (that breaks JSON parsing). Structure as separate punctuation tokens:

```json
{ "displayPinyin": "：\u201c", "normalizedPinyin": "", "english": ":", "chinese": "：\"" },
// ... quoted words ...
{ "displayPinyin": "。\u201d", "normalizedPinyin": "", "english": ".", "chinese": "。\"" }
```

## Consistency Validation

Before finalizing a story, verify:

1. **chineseText reconstruction**: Concatenating all `word.chinese` values in a sentence should exactly equal `chineseText`.
2. **displayPinyin readability**: Concatenating all `word.displayPinyin` values should produce a natural, readable pinyin sentence.
3. **normalizedPinyin consistency**: Check that common words (他, 她, 了, 的, 是, etc.) use the same `normalizedPinyin` as existing stories.
4. **Valid JSON**: The file must be parseable as JSON. Run `python3 -c "import json; json.load(open('filename.json'))"` to verify.
5. **No ASCII quotes inside strings**: Search for patterns where `"` appears inside Chinese text — these will break JSON.

## Content Guidelines

- **Target level**: HSK 1-3 (beginner to lower-intermediate). Use simple sentence structures.
- **Sentence count**: 15-25 sentences per story. Enough to tell a complete story without being overwhelming.
- **Sentence length**: Keep sentences short — ideally 5-12 words. Split complex sentences into multiple simpler ones.
- **Vocabulary**: Introduce new words gradually. Reuse core vocabulary across sentences so the reader sees words multiple times.
- **Story types**: Folk tales, fables, and simple narratives work well. They have clear plots and repetitive structures that reinforce vocabulary.
- **Natural Chinese**: Write sentences that sound natural in Chinese, not direct translations from English. Use appropriate measure words, aspect markers, and sentence-final particles.

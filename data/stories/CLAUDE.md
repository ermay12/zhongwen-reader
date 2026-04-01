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
A contextual translation aimed at first-time Chinese learners. Most definitions should be brief (1-4 words), but important words deserve more detail. The goal is to help a learner understand *why* a word means what it means.

**Compound words** — break down the components when it aids understanding:
- `"grew up (zhǎng = grow, dà = big)"`
- `"ran to (pǎo = run, dào = arrive at)"`
- `"once upon a time (cóng = from, qián = before)"`
- `"fireplace (bì = wall, lú = furnace)"`

**Grammar particles** — use parenthetical descriptions that explain function:
- `"(completed action marker)"` for 了 as aspect marker
- `"(change of state marker)"` for 了 indicating a new situation
- `"'s (possession marker)"` for 的 as possessive
- `"(descriptive particle; links adjective to noun)"` for 的 linking descriptions
- `"(passive marker; marks receiver of action)"` for 被

**Measure words** — explain what they're used for:
- `"(measure word for animals)"`
- `"(measure word for buildings)"`
- `"(general measure word)"` for 个

**Structural/common words** — add a brief note about general meaning on first occurrence:
- `"used (indicates using something)"` for 用
- `"to; toward (directs speech at someone)"` for 对
- `"but (conjunction)"` for 但是
- `"again (indicates repetition)"` for 又
- `"is/was (linking verb, like English 'to be')"` for 是

**Pattern explanations** — when a grammar pattern is important:
- `"can't blow down (bù between verb+result = impossible)"` for 吹不倒
- `"never again (with 不, emphasizes 'never')"` for 再也

**Simple words** — don't over-explain. Direct translations are fine:
- `"pig"`, `"house"`, `"three"`, `"big"`, `"said"`, `"ran"`

**Style notes:**
- Keep the tone practical, not academic
- Don't add breakdowns where the components aren't helpful or meaningful
- Be consistent: the same word should get a similar definition across stories
- On repeated appearances of a word within a story, the definition can be shorter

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
6. **No smart quotes as JSON delimiters**: Unicode smart quotes (`"` U+201C, `"` U+201D) must ONLY appear inside string values (for Chinese quoted speech), never as JSON structural quotes. All JSON property names and string delimiters must use ASCII `"` (U+0022). This is a common issue when editing these files — always validate after editing.

## Content Guidelines

- **Target level**: HSK 1-3 (beginner to lower-intermediate). Use simple sentence structures.
- **Sentence count**: 15-25 sentences per story. Enough to tell a complete story without being overwhelming.
- **Sentence length**: Keep sentences short — ideally 5-12 words. Split complex sentences into multiple simpler ones.
- **Vocabulary**: Introduce new words gradually. Reuse core vocabulary across sentences so the reader sees words multiple times.
- **Story types**: Folk tales, fables, and simple narratives work well. They have clear plots and repetitive structures that reinforce vocabulary.
- **Natural Chinese**: Write sentences that sound natural in Chinese, not direct translations from English. Use appropriate measure words, aspect markers, and sentence-final particles.

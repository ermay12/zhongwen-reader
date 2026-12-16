import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSettings } from '@/hooks/useSettings';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';
import { WordStatus } from '@/types/words';

interface WordTokenProps {
  word: Word;
  onPress: (word: Word) => void;
  isFamiliar?: boolean;
}

export default function WordToken({ word, onPress, isFamiliar }: WordTokenProps) {
  const colors = useColors();
  const styles = useStyles();
  const { settings } = useSettings();
  const { getWordStatus } = useWordStore();
  const { readingLevelFor } = useSpacedRepetition();
  const isPunctuation = word.normalizedPinyin === '' || !word.chinese;
  const status: WordStatus = isPunctuation ? 'learned' : getWordStatus(word.chinese);

  // If every character in the word is at reading level >= 2, drop the pinyin
  // and show just the hanzi. Level 2 keeps the yellow highlight as a "you're
  // working on this" cue; level 3 (mastered) renders bare.
  const chars = isPunctuation ? [] : [...word.chinese];
  const charLevels = chars.map((c) => readingLevelFor(c));
  const allCharsAtL2Plus = chars.length > 0 && charLevels.every((lvl) => lvl !== undefined && lvl >= 2);
  const allCharsMastered = allCharsAtL2Plus && charLevels.every((lvl) => lvl === 3);
  const showHanziOnly = allCharsAtL2Plus;

  const backgroundStyle = isPunctuation
    ? {}
    : showHanziOnly
      ? allCharsMastered
        ? {}
        : { backgroundColor: colors.wordSeen, borderRadius: 6 }
      : status === 'new'
        ? { backgroundColor: colors.wordNew, borderRadius: 6 }
        : status === 'seen'
          ? { backgroundColor: colors.wordSeen, borderRadius: 6 }
          : {};

  const textColor = isPunctuation
    ? colors.text
    : showHanziOnly
      ? allCharsMastered
        ? colors.text
        : colors.wordSeenText
      : status === 'new'
        ? colors.wordNewText
        : status === 'seen'
          ? (isFamiliar ? colors.wordFamiliarText : colors.wordSeenText)
          : colors.text;

  const handlePress = () => {
    if (!isPunctuation) {
      onPress(word);
    }
  };

  const displayText = showHanziOnly ? word.chinese : word.displayPinyin;

  return (
    <Pressable
      onPress={handlePress}
      style={[styles.token, backgroundStyle]}
    >
      <Text style={[styles.text, { color: textColor, fontSize: settings.sentenceFontSize }]}>
        {displayText}
      </Text>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  token: {
    paddingVertical: 2,
    paddingHorizontal: 1,
    marginVertical: 2,
  },
  text: {
    fontSize: 18,
  },
}));

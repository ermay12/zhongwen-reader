import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';
import { WordStatus } from '@/types/words';

interface WordTokenProps {
  word: Word;
  onPress: (word: Word) => void;
  isFamiliar?: boolean;
  /** If true, treat a 'writing'-stage word as already practiced this session (black, no gating). */
  isPracticed?: boolean;
}

export default function WordToken({ word, onPress, isFamiliar, isPracticed }: WordTokenProps) {
  const { settings } = useSettings();
  const { getWordStatus } = useWordStore();
  const isPunctuation = word.normalizedPinyin === '' || !word.chinese;
  const rawStatus: WordStatus = isPunctuation ? 'learned' : getWordStatus(word.chinese);
  const status: WordStatus = rawStatus === 'writing' && isPracticed ? 'learned' : rawStatus;

  const showChineseInstead = status === 'char-only' || status === 'mastered';

  const backgroundStyle = isPunctuation
    ? {}
    : status === 'new'
      ? { backgroundColor: Colors.wordNew, borderRadius: 6 }
      : status === 'seen'
        ? { backgroundColor: Colors.wordSeen, borderRadius: 6 }
        : status === 'char-only'
          ? { backgroundColor: Colors.wordSeen, borderRadius: 6 }
          : {};

  const textColor = isPunctuation
    ? Colors.text
    : status === 'new'
      ? Colors.wordNewText
      : status === 'seen'
        ? (isFamiliar ? Colors.wordFamiliarText : Colors.wordSeenText)
        : status === 'writing'
          ? Colors.wordWritingText
          : status === 'char-only'
            ? Colors.wordSeenText
            : Colors.text;

  const handlePress = () => {
    if (!isPunctuation) {
      onPress(word);
    }
  };

  const displayText = showChineseInstead ? word.chinese : word.displayPinyin;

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

const styles = StyleSheet.create({
  token: {
    paddingVertical: 2,
    paddingHorizontal: 1,
    marginVertical: 2,
  },
  text: {
    fontSize: 18,
  },
});

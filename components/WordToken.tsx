import React from 'react';
import { Pressable, Text, StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';

interface WordTokenProps {
  word: Word;
  onPress: (word: Word) => void;
  isFamiliar?: boolean;
}

export default function WordToken({ word, onPress, isFamiliar }: WordTokenProps) {
  const { settings } = useSettings();
  const { getWordStatus } = useWordStore();
  const isPunctuation = word.normalizedPinyin === '' || !word.chinese;
  const status = isPunctuation ? 'learned' : getWordStatus(word.chinese);

  const backgroundStyle = isPunctuation
    ? {}
    : status === 'new'
      ? { backgroundColor: Colors.wordNew, borderRadius: 6 }
      : status === 'seen'
        ? { backgroundColor: Colors.wordSeen, borderRadius: 6 }
        : {};

  const textColor = isPunctuation
    ? Colors.text
    : status === 'new'
      ? Colors.wordNewText
      : status === 'seen'
        ? (isFamiliar ? Colors.wordFamiliarText : Colors.wordSeenText)
        : Colors.text;

  const handlePress = () => {
    if (!isPunctuation) {
      onPress(word);
    }
  };

  return (
    <Pressable
      onPress={handlePress}
      style={[styles.token, backgroundStyle]}
    >
      <Text style={[styles.text, { color: textColor, fontSize: settings.sentenceFontSize }]}>
        {word.displayPinyin}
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

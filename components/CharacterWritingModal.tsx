import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Image,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';

interface CharacterWritingModalProps {
  word: Word | null;
  /** 'guided' shows gif by default; 'unguided' hides it behind a reveal button. */
  mode: 'guided' | 'unguided' | null;
  onClose: () => void;
  onSubmit: (word: Word) => void;
}

function getCodepoints(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0);
    if (code !== undefined) out.push(code);
  }
  return out;
}

function gifUrl(codepoint: number): string {
  return `https://www.strokeorder.com/assets/bishun/animation/${codepoint}.gif`;
}

export default function CharacterWritingModal({ word, mode, onClose, onSubmit }: CharacterWritingModalProps) {
  const { width } = useWindowDimensions();
  const [input, setInput] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [gifIndex, setGifIndex] = useState(0);
  const flatListRef = useRef<FlatList<number>>(null);

  const codepoints = useMemo(() => (word ? getCodepoints(word.chinese) : []), [word]);
  const visible = word !== null && mode !== null;
  const showGifByDefault = mode === 'guided';
  const gifVisible = showGifByDefault || revealed;

  useEffect(() => {
    if (visible) {
      setInput('');
      setRevealed(false);
      setGifIndex(0);
    }
  }, [visible, word]);

  if (!visible || !word) return null;

  const isMatch = input.trim() === word.chinese;
  const gifSize = Math.min(width - 96, 240);

  const handleSubmit = () => {
    Keyboard.dismiss();
    onSubmit(word);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <Ionicons name="close" size={24} color={Colors.textSecondary} />
          </Pressable>

          <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
          <Text style={styles.english}>{word.english}</Text>
          <TtsButton text={word.chinese} size={24} />

          <View style={[styles.gifContainer, { height: gifSize + 32 }]}>
            {gifVisible ? (
              <>
                <FlatList
                  ref={flatListRef}
                  data={codepoints}
                  keyExtractor={(cp, i) => `${cp}-${i}`}
                  horizontal
                  pagingEnabled
                  showsHorizontalScrollIndicator={false}
                  getItemLayout={(_, index) => ({
                    length: gifSize,
                    offset: gifSize * index,
                    index,
                  })}
                  onMomentumScrollEnd={(e) => {
                    const i = Math.round(e.nativeEvent.contentOffset.x / gifSize);
                    setGifIndex(i);
                  }}
                  style={{ width: gifSize, height: gifSize }}
                  renderItem={({ item }) => (
                    <View style={{ width: gifSize, height: gifSize, alignItems: 'center', justifyContent: 'center' }}>
                      <Image
                        source={{ uri: gifUrl(item) }}
                        style={{ width: gifSize, height: gifSize }}
                        resizeMode="contain"
                      />
                    </View>
                  )}
                />
                {codepoints.length > 1 && (
                  <View style={styles.dots}>
                    {codepoints.map((_, i) => (
                      <View
                        key={i}
                        style={[styles.dot, i === gifIndex && styles.dotActive]}
                      />
                    ))}
                  </View>
                )}
              </>
            ) : (
              <Pressable
                onPress={() => setRevealed(true)}
                style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
              >
                <Ionicons name="eye-outline" size={18} color={Colors.primary} />
                <Text style={styles.revealButtonText}>Reveal stroke order</Text>
              </Pressable>
            )}
          </View>

          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="Write the character"
            placeholderTextColor={Colors.textSecondary}
            style={[styles.input, isMatch && styles.inputMatch]}
            autoCorrect={false}
            autoCapitalize="none"
          />

          <Pressable
            onPress={handleSubmit}
            disabled={input.length === 0}
            style={({ pressed }) => [
              styles.submitButton,
              input.length === 0 && styles.submitButtonDisabled,
              pressed && styles.pressed,
            ]}
          >
            <Text style={styles.submitButtonText}>
              {isMatch ? 'Submit ✓' : 'Submit'}
            </Text>
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 24,
    width: '88%',
    maxWidth: 360,
    alignItems: 'center',
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  closeButton: {
    position: 'absolute',
    top: 12,
    right: 12,
    zIndex: 1,
    padding: 4,
  },
  pinyin: {
    fontSize: 22,
    fontWeight: '600',
    color: Colors.text,
    marginTop: 4,
  },
  english: {
    fontSize: 15,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  gifContainer: {
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dots: {
    flexDirection: 'row',
    gap: 6,
    marginTop: 6,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.border,
  },
  dotActive: {
    backgroundColor: Colors.primary,
  },
  revealButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.translationBg,
  },
  revealButtonText: {
    color: Colors.primary,
    fontSize: 14,
    fontWeight: '600',
  },
  input: {
    width: '100%',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 28,
    color: Colors.text,
    textAlign: 'center',
    backgroundColor: Colors.background,
  },
  inputMatch: {
    borderColor: Colors.wordFamiliarText,
    backgroundColor: '#E8F5E9',
  },
  submitButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 4,
    minWidth: 160,
    alignItems: 'center',
  },
  submitButtonDisabled: {
    opacity: 0.5,
  },
  submitButtonText: {
    color: Colors.textLight,
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.6,
  },
});

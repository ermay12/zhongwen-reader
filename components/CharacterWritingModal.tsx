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
import { useSafeAreaInsets } from 'react-native-safe-area-context';

interface CharacterWritingModalProps {
  word: Word | null;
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

export default function CharacterWritingModal({ word, onClose, onSubmit }: CharacterWritingModalProps) {
  const { width } = useWindowDimensions();
  const insets = useSafeAreaInsets();
  const [input, setInput] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [gifIndex, setGifIndex] = useState(0);
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const flatListRef = useRef<FlatList<number>>(null);
  const inputRef = useRef<TextInput>(null);

  const codepoints = useMemo(() => (word ? getCodepoints(word.chinese) : []), [word]);
  const visible = word !== null;

  useEffect(() => {
    if (visible) {
      setInput('');
      setRevealed(false);
      setGifIndex(0);
    }
  }, [visible, word]);

  useEffect(() => {
    const showSub = Keyboard.addListener('keyboardDidShow', () => setKeyboardVisible(true));
    const hideSub = Keyboard.addListener('keyboardDidHide', () => setKeyboardVisible(false));
    return () => {
      showSub.remove();
      hideSub.remove();
    };
  }, []);

  if (!visible || !word) return null;

  const isMatch = input.trim() === word.chinese;
  // Shrink the gif while the keyboard is up so it plus the input fits above it.
  const gifSize = keyboardVisible
    ? Math.min(width - 140, 140)
    : Math.min(width - 96, 240);

  const handleClose = () => {
    Keyboard.dismiss();
    onClose();
  };

  const handleSubmit = () => {
    if (!isMatch) return;
    Keyboard.dismiss();
    onSubmit(word);
  };

  return (
    <Modal
      visible
      transparent
      animationType="fade"
      onRequestClose={handleClose}
    >
      <View
        style={[
          styles.backdrop,
          keyboardVisible && { justifyContent: 'flex-start', paddingTop: insets.top + 20 },
        ]}
      >
        <Pressable style={StyleSheet.absoluteFill} onPress={handleClose} />
        <View style={[styles.card, keyboardVisible && styles.cardCompact]}>
          <Pressable style={styles.closeButton} onPress={handleClose}>
            <Ionicons name="close" size={24} color={Colors.textSecondary} />
          </Pressable>

          {!revealed && (
            <>
              <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
              <Text style={styles.english}>{word.english}</Text>
              <TtsButton text={word.chinese} size={24} />
            </>
          )}

          <View style={[styles.gifContainer, revealed ? { height: gifSize + (codepoints.length > 1 ? 20 : 0) } : styles.revealContainerCollapsed]}>
            {revealed ? (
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
                onPress={() => {
                  setRevealed(true);
                  // Re-focus the input so the keyboard stays up, but after the layout shifts.
                  setTimeout(() => inputRef.current?.focus(), 50);
                }}
                style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
              >
                <Ionicons name="eye-outline" size={18} color={Colors.primary} />
                <Text style={styles.revealButtonText}>Reveal stroke order</Text>
              </Pressable>
            )}
          </View>

          <TextInput
            ref={inputRef}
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
            disabled={!isMatch}
            style={({ pressed }) => [
              styles.submitButton,
              !isMatch && styles.submitButtonDisabled,
              pressed && isMatch && styles.pressed,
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
  cardCompact: {
    paddingVertical: 14,
    paddingHorizontal: 18,
    gap: 8,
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
    marginTop: 4,
    alignItems: 'center',
    justifyContent: 'center',
  },
  revealContainerCollapsed: {
    marginTop: 4,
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
    paddingVertical: 10,
    fontSize: 26,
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
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 2,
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

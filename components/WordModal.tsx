import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import React, { useEffect } from 'react';
import { Modal, Pressable, StyleSheet, Text, View } from 'react-native';

interface WordModalProps {
  word: Word | null;
  onClose: () => void;
}

export default function WordModal({ word, onClose }: WordModalProps) {
  const { markSeen, markLearned, unmarkLearned, getWordStatus } = useWordStore();
  const { settings } = useSettings();

  const status = word && word.normalizedPinyin ? getWordStatus(word.normalizedPinyin) : 'new';
  const isLearned = status === 'learned';

  useEffect(() => {
    if (word && word.normalizedPinyin) {
      markSeen(word.normalizedPinyin);
      // Play TTS immediately when opening the modal
      Speech.stop();
      Speech.speak(word.chinese, { language: 'zh-CN', rate: 0.8, ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}) });
    }
  }, [word, markSeen, settings.ttsVoiceIdentifier]);

  return (
    <Modal
      visible={word !== null}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => { }}>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <Ionicons name="close" size={24} color={Colors.textSecondary} />
          </Pressable>

          {word && (
            <View style={styles.content}>
              <Text style={styles.chinese}>{word.chinese}</Text>
              <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
              <Text style={styles.english}>{word.english}</Text>

              <TtsButton text={word.chinese} size={28} />

              <Pressable
                onPress={() => {
                  if (isLearned) {
                    unmarkLearned(word.normalizedPinyin);
                  } else {
                    markLearned(word.normalizedPinyin);
                    onClose();
                  }
                }}
                style={({ pressed }) => [
                  isLearned ? styles.stillLearningButton : styles.learnedButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={isLearned ? styles.stillLearningButtonText : styles.learnedButtonText}>
                  {isLearned ? 'Still learning' : 'I know this word'}
                </Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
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
    width: '85%',
    maxWidth: 340,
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
  content: {
    alignItems: 'center',
    gap: 12,
    paddingTop: 8,
  },
  chinese: {
    fontSize: 36,
    fontWeight: '700',
    color: Colors.text,
  },
  pinyin: {
    fontSize: 20,
    color: Colors.textSecondary,
  },
  english: {
    fontSize: 18,
    color: Colors.text,
    textAlign: 'center',
  },
  learnedButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 8,
  },
  stillLearningButton: {
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 8,
  },
  pressed: {
    opacity: 0.6,
  },
  learnedButtonText: {
    color: Colors.textLight,
    fontSize: 16,
    fontWeight: '600',
  },
  stillLearningButtonText: {
    color: Colors.text,
    fontSize: 16,
    fontWeight: '600',
  },
});

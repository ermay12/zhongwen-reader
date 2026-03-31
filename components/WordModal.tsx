import React, { useEffect } from 'react';
import { Modal, View, Text, Pressable, StyleSheet } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Colors } from '@/constants/theme';
import { useWordStore } from '@/hooks/useWordStore';
import { Word } from '@/types/story';
import TtsButton from '@/components/TtsButton';

interface WordModalProps {
  word: Word | null;
  onClose: () => void;
}

export default function WordModal({ word, onClose }: WordModalProps) {
  const { markSeen, markLearned } = useWordStore();

  useEffect(() => {
    if (word && word.normalizedPinyin) {
      markSeen(word.normalizedPinyin);
    }
  }, [word]);

  return (
    <Modal
      visible={word !== null}
      transparent
      animationType="fade"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.card} onPress={() => {}}>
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
                  markLearned(word.normalizedPinyin);
                  onClose();
                }}
                style={({ pressed }) => [
                  styles.learnedButton,
                  pressed && styles.pressed,
                ]}
              >
                <Text style={styles.learnedButtonText}>I know this word</Text>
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
  pressed: {
    opacity: 0.6,
  },
  learnedButtonText: {
    color: Colors.textLight,
    fontSize: 16,
    fontWeight: '600',
  },
});

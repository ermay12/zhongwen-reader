import StrokeOrderSvg from '@/components/StrokeOrderSvg';
import TtsButton from '@/components/TtsButton';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { Word } from '@/types/story';
import { SrsLevel, SrsMode } from '@/types/spacedRepetition';
import { Ionicons } from '@expo/vector-icons';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';

interface CharacterLevelModalProps {
  word: Word | null;
  onClose: () => void;
  onDone: (word: Word) => void;
}

interface CharMeta {
  char: string;
  pinyin: string;
  english: string;
}

/** "Don't study" sentinel — the picker treats null as "remove from SRS pool". */
type LevelChoice = SrsLevel | null;

function getCodepoints(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0);
    if (code !== undefined) out.push(code);
  }
  return out;
}

/**
 * Split a word into per-character meta. If `displayPinyin` cleanly splits on
 * whitespace into N parts matching the N chars, each char gets its own pinyin;
 * otherwise every char falls back to the full word pinyin (the SRS picker only
 * needs *some* pinyin to display, and we don't want to silently drop chars).
 */
function splitCharMeta(word: Word): CharMeta[] {
  const chars = [...word.chinese];
  const parts = word.displayPinyin.trim().split(/\s+/).filter(Boolean);
  const aligned = parts.length === chars.length;
  const fallback = word.displayPinyin.trim();
  return chars.map((ch, i) => ({
    char: ch,
    pinyin: aligned ? parts[i] : fallback,
    english: word.english,
  }));
}

interface LevelChoiceRowProps {
  label: string;
  selected: LevelChoice;
  onPick: (choice: LevelChoice) => void;
}

function LevelChoiceRow({ label, selected, onPick }: LevelChoiceRowProps) {
  const colors = useColors();
  const styles = useStyles();
  const options: { value: LevelChoice; label: string; color: string }[] = [
    { value: 1, label: 'Level 1', color: colors.wordWritingText },
    { value: 2, label: 'Level 2', color: colors.wordSeen },
    { value: 3, label: 'Level 3', color: colors.tint },
    { value: null, label: "Don't study", color: colors.textSecondary },
  ];
  return (
    <View style={styles.choiceRow}>
      <Text style={styles.choiceLabel}>{label}</Text>
      <View style={styles.choiceButtons}>
        {options.map((opt) => {
          const isSelected = selected === opt.value;
          return (
            <Pressable
              key={String(opt.value)}
              onPress={() => onPick(opt.value)}
              style={({ pressed }) => [
                styles.choiceButton,
                { borderColor: opt.color },
                isSelected && { backgroundColor: opt.color },
                pressed && styles.pressed,
              ]}
            >
              <Text
                style={[
                  styles.choiceButtonText,
                  { color: isSelected ? colors.textOnTint : opt.color },
                ]}
                numberOfLines={1}
              >
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function CharacterLevelModal({ word, onClose, onDone }: CharacterLevelModalProps) {
  const colors = useColors();
  const styles = useStyles();
  const { width } = useWindowDimensions();
  const [revealed, setRevealed] = useState(false);
  const [svgIndex, setSvgIndex] = useState(0);
  const flatListRef = useRef<FlatList<number>>(null);

  const {
    recordReviewFor,
    removeCharacterFor,
    readingLevelFor,
    writingLevelFor,
  } = useSpacedRepetition();

  const codepoints = useMemo(() => (word ? getCodepoints(word.chinese) : []), [word]);
  const charMeta = useMemo(() => (word ? splitCharMeta(word) : []), [word]);
  const visible = word !== null;

  useEffect(() => {
    if (visible) {
      setRevealed(false);
      setSvgIndex(0);
    }
  }, [visible, word]);

  if (!visible || !word) return null;

  const svgSize = Math.min(width - 96, 240);

  const handlePickLevel = (mode: SrsMode, meta: CharMeta, choice: LevelChoice) => {
    if (choice === null) {
      removeCharacterFor(mode, meta.char);
    } else {
      recordReviewFor(mode, meta.char, choice, {
        pinyin: meta.pinyin,
        english: meta.english,
      });
    }
  };

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View style={styles.card}>
          <Pressable style={styles.closeButton} onPress={onClose}>
            <Ionicons name="close" size={24} color={colors.textSecondary} />
          </Pressable>

          <ScrollView
            style={styles.scroll}
            contentContainerStyle={styles.content}
            showsVerticalScrollIndicator={false}
          >
            <Text style={styles.chinese}>{word.chinese}</Text>
            <Text style={styles.pinyin}>{word.displayPinyin.trim()}</Text>
            <Text style={styles.english}>{word.english}</Text>
            <TtsButton text={word.chinese} size={24} />

            <View
              style={[
                styles.svgContainer,
                revealed && { height: svgSize + (codepoints.length > 1 ? 20 : 0) },
              ]}
            >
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
                      length: svgSize,
                      offset: svgSize * index,
                      index,
                    })}
                    onMomentumScrollEnd={(e) => {
                      const i = Math.round(e.nativeEvent.contentOffset.x / svgSize);
                      setSvgIndex(i);
                    }}
                    style={{ width: svgSize, height: svgSize }}
                    renderItem={({ item }) => (
                      <View
                        style={{
                          width: svgSize,
                          height: svgSize,
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <StrokeOrderSvg codepoint={item} size={svgSize} />
                      </View>
                    )}
                  />
                  {codepoints.length > 1 && (
                    <View style={styles.dots}>
                      {codepoints.map((_, i) => (
                        <View key={i} style={[styles.dot, i === svgIndex && styles.dotActive]} />
                      ))}
                    </View>
                  )}
                </>
              ) : (
                <Pressable
                  onPress={() => setRevealed(true)}
                  style={({ pressed }) => [styles.revealButton, pressed && styles.pressed]}
                >
                  <Ionicons name="eye-outline" size={18} color={colors.tint} />
                  <Text style={styles.revealButtonText}>Reveal stroke order</Text>
                </Pressable>
              )}
            </View>

            <Text style={styles.subheading}>Add to your Hanzi practice set?</Text>

            {charMeta.map((meta, i) => {
              const reading = readingLevelFor(meta.char) ?? null;
              const writing = writingLevelFor(meta.char) ?? null;
              return (
                <View
                  key={`${meta.char}-${i}`}
                  style={[
                    styles.charBlock,
                    i < charMeta.length - 1 && styles.charBlockDivider,
                  ]}
                >
                  {charMeta.length > 1 && (
                    <View style={styles.charBlockHeader}>
                      <Text style={styles.charBlockChar}>{meta.char}</Text>
                      <Text style={styles.charBlockPinyin}>{meta.pinyin}</Text>
                    </View>
                  )}
                  <LevelChoiceRow
                    label="Reading"
                    selected={reading}
                    onPick={(choice) => handlePickLevel('reading', meta, choice)}
                  />
                  <LevelChoiceRow
                    label="Writing"
                    selected={writing}
                    onPick={(choice) => handlePickLevel('writing', meta, choice)}
                  />
                </View>
              );
            })}

            <Pressable
              onPress={() => onDone(word)}
              style={({ pressed }) => [styles.doneButton, pressed && styles.pressed]}
            >
              <Text style={styles.doneButtonText}>Done</Text>
            </Pressable>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 24,
    width: '88%',
    maxWidth: 360,
    maxHeight: '85%',
    alignItems: 'center',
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
  scroll: {
    width: '100%',
    flexGrow: 0,
  },
  content: {
    alignItems: 'center',
    gap: 10,
    paddingTop: 4,
    paddingBottom: 4,
  },
  chinese: {
    fontSize: 36,
    fontWeight: '700',
    color: colors.text,
    marginTop: 4,
  },
  pinyin: {
    fontSize: 20,
    fontWeight: '600',
    color: colors.text,
  },
  english: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  svgContainer: {
    marginTop: 4,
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
    backgroundColor: colors.border,
  },
  dotActive: {
    backgroundColor: colors.tint,
  },
  revealButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 16,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.translationBg,
  },
  revealButtonText: {
    color: colors.tint,
    fontSize: 14,
    fontWeight: '600',
  },
  subheading: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    textAlign: 'center',
    marginTop: 8,
  },
  charBlock: {
    width: '100%',
    gap: 8,
    paddingVertical: 8,
  },
  charBlockDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  charBlockHeader: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'center',
    gap: 8,
  },
  charBlockChar: {
    fontSize: 26,
    fontWeight: '700',
    color: colors.text,
  },
  charBlockPinyin: {
    fontSize: 14,
    color: colors.textSecondary,
  },
  choiceRow: {
    width: '100%',
    gap: 4,
  },
  choiceLabel: {
    fontSize: 12,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  choiceButtons: {
    flexDirection: 'row',
    gap: 6,
  },
  choiceButton: {
    flex: 1,
    paddingVertical: 8,
    paddingHorizontal: 4,
    borderRadius: 8,
    borderWidth: 1.5,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: 36,
  },
  choiceButtonText: {
    fontSize: 11,
    fontWeight: '600',
  },
  doneButton: {
    backgroundColor: colors.primary,
    paddingVertical: 10,
    paddingHorizontal: 24,
    borderRadius: 8,
    marginTop: 6,
    minWidth: 160,
    alignItems: 'center',
  },
  doneButtonText: {
    color: colors.textLight,
    fontSize: 16,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.6,
  },
}));

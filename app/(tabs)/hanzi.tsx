import CharacterLevelModal from '@/components/CharacterLevelModal';
import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { characterCounts } from '@/lib/spacedRepetition';
import { SrsLevel, SrsMode } from '@/types/spacedRepetition';
import { Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

function levelFraction(level: SrsLevel | undefined): number {
  if (level === 3) return 1;
  if (level === 2) return 0.5;
  return 0;
}

function ProgressBar({ label, level }: { label: string; level: SrsLevel | undefined }) {
  const styles = useStyles();
  return (
    <View style={styles.charBarRow}>
      <Text style={styles.charBarLabel}>{label}</Text>
      <View style={styles.charBarTrack}>
        <View style={[styles.charBarFill, { width: `${levelFraction(level) * 100}%` }]} />
      </View>
    </View>
  );
}

interface CharacterCardProps {
  character: string;
  pinyin: string;
  readingLevel: SrsLevel | undefined;
  writingLevel: SrsLevel | undefined;
  onPress: () => void;
}

function CharacterCard({
  character,
  pinyin,
  readingLevel,
  writingLevel,
  onPress,
}: CharacterCardProps) {
  const styles = useStyles();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.charCard, pressed && styles.pressed]}
      accessibilityLabel={`${character} — set practice levels`}
    >
      <Text style={styles.charCardHanzi}>{character}</Text>
      <Text style={styles.charCardPinyin} numberOfLines={1}>{pinyin || ' '}</Text>
      <ProgressBar label="R" level={readingLevel} />
      <ProgressBar label="W" level={writingLevel} />
    </Pressable>
  );
}

interface ModeCardProps {
  mode: SrsMode;
  title: string;
  description: string;
  icon: keyof typeof Ionicons.glyphMap;
  l1: number;
  l2: number;
  l3: number;
  canPractice: boolean;
}

function ModeCard({ mode, title, description, icon, l1, l2, l3, canPractice }: ModeCardProps) {
  const colors = useColors();
  const styles = useStyles();
  const total = l1 + l2 + l3;
  return (
    <View style={styles.modeCard}>
      <View style={styles.modeHeader}>
        <Ionicons name={icon} size={24} color={colors.tint} />
        <Text style={styles.modeTitle}>{title}</Text>
      </View>
      <Text style={styles.modeDescription}>{description}</Text>

      <View style={styles.levelRow}>
        <View style={styles.levelCell}>
          <Text style={[styles.levelNumber, { color: colors.wordWritingText }]}>{l1}</Text>
          <Text style={styles.levelCellLabel}>Level 1</Text>
        </View>
        <View style={styles.levelCell}>
          <Text style={[styles.levelNumber, { color: colors.wordSeen }]}>{l2}</Text>
          <Text style={styles.levelCellLabel}>Level 2</Text>
        </View>
        <View style={styles.levelCell}>
          <Text style={[styles.levelNumber, { color: colors.tint }]}>{l3}</Text>
          <Text style={styles.levelCellLabel}>Level 3</Text>
        </View>
      </View>

      <Pressable
        onPress={() => router.push({ pathname: '/hanzi/practice' as any, params: { mode } })}
        disabled={!canPractice}
        style={({ pressed }) => [
          styles.practiceButton,
          !canPractice && styles.practiceButtonDisabled,
          pressed && canPractice && styles.pressed,
        ]}
      >
        <Text style={styles.practiceButtonText}>
          {total === 0 ? 'Start practicing' : 'Continue practicing'}
        </Text>
      </Pressable>

      {!canPractice && (
        <Text style={styles.lockedText}>
          Mark some words as “learned” first — characters from learned words become available here.
        </Text>
      )}
    </View>
  );
}

export default function HanziScreen() {
  const colors = useColors();
  const styles = useStyles();
  const {
    isLoaded,
    readingState,
    writingState,
    candidates,
    refreshCandidates,
  } = useSpacedRepetition();

  // Words marked as learned elsewhere (the reader, the vocab tab) become
  // practice candidates here, so pick them up on focus rather than recomputing
  // the whole pool every time a word is tapped mid-story.
  useFocusEffect(
    useCallback(() => {
      refreshCandidates();
    }, [refreshCandidates]),
  );

  // Character the grid handed to the level modal. The modal takes a Word, so a
  // single grid character is wrapped as a one-character word.
  const [levelWord, setLevelWord] = useState<Word | null>(null);

  const readingCounts = useMemo(() => characterCounts(readingState), [readingState]);
  const writingCounts = useMemo(() => characterCounts(writingState), [writingState]);

  const practicedChars = useMemo(() => {
    const set = new Set<string>();
    for (const ch in readingState.characters) set.add(ch);
    for (const ch in writingState.characters) set.add(ch);

    const freqMap = new Map<string, number>();
    const pinyinMap = new Map<string, string>();
    const englishMap = new Map<string, string>();
    for (const c of candidates) {
      freqMap.set(c.character, c.frequency);
      pinyinMap.set(c.character, c.pinyin);
      englishMap.set(c.character, c.english);
    }

    return [...set]
      .map((ch) => ({
        character: ch,
        pinyin:
          pinyinMap.get(ch) ??
          readingState.meta[ch]?.pinyin ??
          writingState.meta[ch]?.pinyin ??
          '',
        english:
          englishMap.get(ch) ??
          readingState.meta[ch]?.english ??
          writingState.meta[ch]?.english ??
          '',
        readingLevel: readingState.characters[ch]?.level,
        writingLevel: writingState.characters[ch]?.level,
        frequency: freqMap.get(ch) ?? 0,
      }))
      .sort((a, b) => b.frequency - a.frequency);
  }, [readingState, writingState, candidates]);

  if (!isLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  const haveAnyChars = candidates.length > 0;
  const readingCanPractice = haveAnyChars || Object.keys(readingState.characters).length > 0;
  const writingCanPractice = haveAnyChars || Object.keys(writingState.characters).length > 0;

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <Text style={styles.header}>Hanzi Practice</Text>
        <Text style={styles.subheader}>
          Drill the characters from words you’ve marked as learned. Reading and writing progress is tracked separately.
        </Text>

        <View style={styles.legend}>
          <Text style={styles.legendTitle}>The three levels</Text>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: colors.wordWritingText }]} />
            <Text style={styles.legendText}>
              <Text style={styles.legendStrong}>Level 1</Text> — don’t know it well yet (shown often)
            </Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: colors.wordSeen }]} />
            <Text style={styles.legendText}>
              <Text style={styles.legendStrong}>Level 2</Text> — know it OK (shown less)
            </Text>
          </View>
          <View style={styles.legendRow}>
            <View style={[styles.legendDot, { backgroundColor: colors.tint }]} />
            <Text style={styles.legendText}>
              <Text style={styles.legendStrong}>Level 3</Text> — mastered (shown rarely)
            </Text>
          </View>
        </View>

        <ModeCard
          mode="reading"
          title="Reading"
          description="A character is shown — type its pinyin."
          icon="eye-outline"
          l1={readingCounts[1]}
          l2={readingCounts[2]}
          l3={readingCounts[3]}
          canPractice={readingCanPractice}
        />

        <ModeCard
          mode="writing"
          title="Writing"
          description="The pinyin is shown — write the character."
          icon="brush-outline"
          l1={writingCounts[1]}
          l2={writingCounts[2]}
          l3={writingCounts[3]}
          canPractice={writingCanPractice}
        />

        {practicedChars.length > 0 && (
          <View style={styles.charSection}>
            <Text style={styles.charSectionTitle}>Your characters</Text>
            <Text style={styles.charSectionHint}>Tap a character to change its levels.</Text>
            <View style={styles.charGrid}>
              {practicedChars.map((c) => (
                <CharacterCard
                  key={c.character}
                  character={c.character}
                  pinyin={c.pinyin}
                  readingLevel={c.readingLevel}
                  writingLevel={c.writingLevel}
                  onPress={() =>
                    setLevelWord({
                      chinese: c.character,
                      displayPinyin: c.pinyin,
                      normalizedPinyin: c.pinyin.toLowerCase().replace(/\s+/g, ''),
                      english: c.english,
                    })
                  }
                />
              ))}
            </View>
          </View>
        )}
      </ScrollView>
      <CharacterLevelModal
        word={levelWord}
        onClose={() => setLevelWord(null)}
        onDone={() => setLevelWord(null)}
      />
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  loading: {
    flex: 1, backgroundColor: colors.background,
    justifyContent: 'center', alignItems: 'center',
  },
  content: { padding: 16, paddingBottom: 32, gap: 16 },
  header: { fontSize: 22, fontWeight: '600', color: colors.text },
  subheader: { fontSize: 14, color: colors.textSecondary, lineHeight: 20 },
  legend: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    gap: 8,
  },
  legendTitle: {
    fontSize: 13, fontWeight: '600', color: colors.textSecondary,
    textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 2,
  },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  legendDot: { width: 10, height: 10, borderRadius: 5 },
  legendText: { flex: 1, fontSize: 13, color: colors.text },
  legendStrong: { fontWeight: '700' },
  modeCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    gap: 12,
  },
  modeHeader: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  modeTitle: { fontSize: 18, fontWeight: '600', color: colors.text },
  modeDescription: { fontSize: 14, color: colors.textSecondary },
  levelRow: { flexDirection: 'row', justifyContent: 'space-around', paddingVertical: 4 },
  levelCell: { alignItems: 'center', gap: 2 },
  levelNumber: { fontSize: 26, fontWeight: '700' },
  levelCellLabel: { fontSize: 12, color: colors.textSecondary, fontWeight: '500' },
  practiceButton: {
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  practiceButtonDisabled: {
    backgroundColor: colors.border,
  },
  practiceButtonText: {
    color: colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  lockedText: {
    fontSize: 12,
    color: colors.textSecondary,
    textAlign: 'center',
    fontStyle: 'italic',
  },
  pressed: { opacity: 0.6 },
  charSection: { gap: 10, marginTop: 4 },
  charSectionTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  charSectionHint: {
    fontSize: 12,
    color: colors.textSecondary,
    marginTop: -4,
  },
  charGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  charCard: {
    width: '31.5%',
    backgroundColor: colors.surface,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 10,
    paddingHorizontal: 8,
    gap: 4,
    alignItems: 'center',
  },
  charCardHanzi: { fontSize: 28, fontWeight: '600', color: colors.text },
  charCardPinyin: { fontSize: 12, color: colors.textSecondary, marginBottom: 4 },
  charBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'stretch',
  },
  charBarLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: colors.textSecondary,
    width: 10,
  },
  charBarTrack: {
    flex: 1,
    height: 6,
    backgroundColor: colors.border,
    borderRadius: 3,
    overflow: 'hidden',
  },
  charBarFill: {
    height: '100%',
    backgroundColor: colors.tint,
    borderRadius: 3,
  },
}));

import { strokeOrderSvgs } from '@/assets/svgs-still';
import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { pinyinMatches } from '@/lib/spacedRepetition';
import { SrsLevel, SrsMode, SRS_LEVEL_LABEL } from '@/types/spacedRepetition';
import { Ionicons } from '@expo/vector-icons';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import { router, useLocalSearchParams, useNavigation } from 'expo-router';
import * as Speech from 'expo-speech';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { SvgXml } from 'react-native-svg';

interface CurrentPrompt {
  character: string;
  pinyin: string;
  english: string;
  isNew: boolean;
}

type Phase = 'prompt' | 'graded';

function getCodepoints(s: string): number[] {
  const out: number[] = [];
  for (const ch of s) {
    const code = ch.codePointAt(0);
    if (code !== undefined) out.push(code);
  }
  return out;
}

const svgCache = new Map<number, string>();

// Mirrors the CharacterWritingModal's CSS-inlining transform so react-native-svg
// can render the makemeahanzi files (which use <style> blocks it doesn't support).
function inlineSvgStyles(xml: string): string {
  const classFill: Record<string, string> = {};
  const textProps: Record<string, string> = {};
  const styleBlock = xml.match(/<style[^>]*>([\s\S]*?)<\/style>/);
  if (styleBlock) {
    const css = styleBlock[1];
    const classRe = /\.([\w-]+)\s*{\s*fill:\s*([^;}]+)\s*;?\s*}/g;
    let m: RegExpExecArray | null;
    while ((m = classRe.exec(css)) !== null) {
      classFill[m[1]] = m[2].trim();
    }
    const textBlock = css.match(/text\s*{([^}]*)}/);
    if (textBlock) {
      for (const decl of textBlock[1].split(';')) {
        const [k, v] = decl.split(':').map((s) => s?.trim());
        if (k && v) textProps[k] = v;
      }
    }
  }
  xml = xml.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');
  xml = xml.replace(/class="([^"]+)"/g, (_full, cls: string) => {
    const fill = classFill[cls];
    return fill ? `fill="${fill}"` : '';
  });
  xml = xml.replace(/<text([^>]*)>/g, (_full, attrs: string) => {
    const styleMatch = attrs.match(/style="([^"]*)"/);
    let newAttrs = attrs.replace(/style="[^"]*"/, '');
    if (styleMatch) {
      const style = styleMatch[1];
      const originMatch = style.match(/transform-origin:\s*([\d.]+)px\s+([\d.]+)px/);
      const transformMatch = style.match(/transform:\s*([^;]+)/);
      if (transformMatch) {
        const t = transformMatch[1].trim();
        if (originMatch) {
          const [, ox, oy] = originMatch;
          newAttrs += ` transform="translate(${ox} ${oy}) ${t} translate(-${ox} -${oy})"`;
        } else {
          newAttrs += ` transform="${t}"`;
        }
      }
    }
    const attrMap: Record<string, string> = {
      'font-family': 'font-family', 'font-size': 'font-size', 'font-weight': 'font-weight',
      fill: 'fill', stroke: 'stroke',
      'stroke-width': 'stroke-width', 'stroke-linecap': 'stroke-linecap',
      'stroke-linejoin': 'stroke-linejoin', 'paint-order': 'paint-order',
    };
    const numericAttrs = new Set(['font-size', 'stroke-width']);
    for (const [k, v] of Object.entries(textProps)) {
      const svgAttr = attrMap[k];
      if (!svgAttr) continue;
      const re = new RegExp(`\\b${svgAttr}="`);
      if (re.test(newAttrs)) continue;
      const cleaned = numericAttrs.has(svgAttr) ? v.replace(/px$/, '') : v;
      newAttrs += ` ${svgAttr}="${cleaned}"`;
    }
    return `<text${newAttrs}>`;
  });
  return xml;
}

function StrokeOrderSvg({ codepoint, size }: { codepoint: number; size: number }) {
  const [xml, setXml] = useState<string | null>(() => svgCache.get(codepoint) ?? null);

  useEffect(() => {
    let cancelled = false;
    const cached = svgCache.get(codepoint);
    if (cached) {
      setXml(cached);
      return;
    }
    const source = strokeOrderSvgs[codepoint];
    if (!source) {
      setXml(null);
      return;
    }
    (async () => {
      try {
        const asset = Asset.fromModule(source);
        await asset.downloadAsync().catch(() => {});
        const uri = asset.localUri ?? asset.uri;
        if (!uri) return;
        let raw: string | null = null;
        if (uri.startsWith('http://') || uri.startsWith('https://')) {
          raw = await (await fetch(uri)).text();
        } else if (uri.startsWith('file://')) {
          raw = await FileSystem.readAsStringAsync(uri);
        } else {
          const dest = `${FileSystem.cacheDirectory}stroke-${codepoint}.svg`;
          const res = await FileSystem.downloadAsync(uri, dest);
          raw = await FileSystem.readAsStringAsync(res.uri);
        }
        if (!raw) return;
        const text = inlineSvgStyles(raw);
        if (cancelled) return;
        svgCache.set(codepoint, text);
        setXml(text);
      } catch {
        // Fallback handled in render.
      }
    })();
    return () => { cancelled = true; };
  }, [codepoint]);

  if (!xml) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
        <Text style={{ fontSize: size * 0.5, color: Colors.text }}>
          {String.fromCodePoint(codepoint)}
        </Text>
      </View>
    );
  }
  return <SvgXml xml={xml} width={size} height={size} />;
}

interface LevelPickerProps {
  onPick: (level: SrsLevel) => void;
}

function LevelPicker({ onPick }: LevelPickerProps) {
  return (
    <View style={styles.levelPicker}>
      <Text style={styles.levelPickerHeader}>How well do you know it?</Text>
      <View style={styles.levelButtonsRow}>
        {([1, 2, 3] as SrsLevel[]).map((level) => {
          const color =
            level === 1 ? Colors.wordWritingText : level === 2 ? '#F5C842' : Colors.primary;
          return (
            <Pressable
              key={level}
              onPress={() => onPick(level)}
              style={({ pressed }) => [
                styles.levelButton,
                { borderColor: color },
                pressed && styles.pressed,
              ]}
            >
              <Text style={[styles.levelButtonNumber, { color }]}>Level {level}</Text>
              <Text style={styles.levelButtonLabel}>{SRS_LEVEL_LABEL[level]}</Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

export default function PracticeScreen() {
  const params = useLocalSearchParams<{ mode?: string }>();
  const mode: SrsMode = params.mode === 'writing' ? 'writing' : 'reading';
  const navigation = useNavigation();
  const { width } = useWindowDimensions();
  const { settings } = useSettings();
  const {
    isLoaded,
    pickNextFor,
    recordReviewFor,
    refreshCandidates,
  } = useSpacedRepetition();

  const [current, setCurrent] = useState<CurrentPrompt | null>(null);
  const [phase, setPhase] = useState<Phase>('prompt');
  const [input, setInput] = useState('');
  const [revealed, setRevealed] = useState(false);
  const [reviewedCount, setReviewedCount] = useState(0);
  const [empty, setEmpty] = useState(false);

  const inputRef = useRef<TextInput>(null);
  const flatListRef = useRef<FlatList<number>>(null);

  useEffect(() => {
    navigation.setOptions({ title: mode === 'reading' ? 'Read Practice' : 'Write Practice' });
  }, [navigation, mode]);

  const advance = useCallback(() => {
    const next = pickNextFor(mode);
    if (!next) {
      setCurrent(null);
      setEmpty(true);
      return;
    }
    setCurrent(next);
    setPhase('prompt');
    setInput('');
    setRevealed(false);
    setEmpty(false);
    // For reading mode, auto-speak the character so the user can hear it after answering.
    // We don't speak on the prompt itself in reading mode (would give the answer away).
    if (mode === 'writing') {
      Speech.stop();
      Speech.speak(next.character, {
        language: 'zh-CN',
        rate: 0.8,
        ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}),
      });
    }
  }, [mode, pickNextFor, settings.ttsVoiceIdentifier]);

  // Refresh candidates then pick the first prompt once loaded.
  useEffect(() => {
    if (!isLoaded) return;
    let cancelled = false;
    (async () => {
      await refreshCandidates();
      if (cancelled) return;
      advance();
    })();
    return () => { cancelled = true; };
  }, [isLoaded, refreshCandidates, advance]);

  const handleLevelPick = useCallback((level: SrsLevel) => {
    if (!current) return;
    recordReviewFor(mode, current.character, level);
    setReviewedCount((n) => n + 1);
    advance();
  }, [advance, current, mode, recordReviewFor]);

  const handleReadingSubmit = useCallback(() => {
    if (!current) return;
    Keyboard.dismiss();
    Speech.stop();
    Speech.speak(current.character, {
      language: 'zh-CN',
      rate: 0.8,
      ...(settings.ttsVoiceIdentifier ? { voice: settings.ttsVoiceIdentifier } : {}),
    });
    setPhase('graded');
  }, [current, settings.ttsVoiceIdentifier]);

  const handleWritingReveal = useCallback(() => {
    setRevealed(true);
    setTimeout(() => inputRef.current?.focus(), 50);
  }, []);

  const writingMatch = !!current && input.trim() === current.character;
  const handleWritingSubmit = useCallback(() => {
    if (!writingMatch) return;
    Keyboard.dismiss();
    setPhase('graded');
  }, [writingMatch]);

  const readingCorrect = !!current && pinyinMatches(input, current.pinyin);

  if (!isLoaded) {
    return (
      <SafeAreaView style={styles.loading} edges={['bottom']}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </SafeAreaView>
    );
  }

  if (empty) {
    return (
      <SafeAreaView style={styles.container} edges={['bottom']}>
        <View style={styles.emptyState}>
          <Ionicons name="checkmark-done-outline" size={48} color={Colors.border} />
          <Text style={styles.emptyTitle}>Nothing to practice yet</Text>
          <Text style={styles.emptyBody}>
            Mark some words as “learned” in stories first — characters from those words become available here.
          </Text>
          <Pressable
            onPress={() => router.back()}
            style={({ pressed }) => [styles.primaryButton, pressed && styles.pressed]}
          >
            <Text style={styles.primaryButtonText}>Go back</Text>
          </Pressable>
        </View>
      </SafeAreaView>
    );
  }

  if (!current) {
    return (
      <SafeAreaView style={styles.loading} edges={['bottom']}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </SafeAreaView>
    );
  }

  const codepoints = getCodepoints(current.character);
  const gifSize = Math.min(width - 96, 220);

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
      <View style={styles.headerBar}>
        <Text style={styles.headerCount}>Reviewed: {reviewedCount}</Text>
        {current.isNew && (
          <View style={styles.newBadge}>
            <Text style={styles.newBadgeText}>NEW</Text>
          </View>
        )}
      </View>

      {mode === 'reading' ? (
        <View style={styles.body}>
          <Text style={styles.bigChinese}>{current.character}</Text>

          {phase === 'prompt' ? (
            <>
              <TextInput
                ref={inputRef}
                value={input}
                onChangeText={setInput}
                placeholder="Type the pinyin (e.g. ni3 or nǐ)"
                placeholderTextColor={Colors.textSecondary}
                style={styles.pinyinInput}
                autoCorrect={false}
                autoCapitalize="none"
                autoFocus
                onSubmitEditing={handleReadingSubmit}
                returnKeyType="done"
              />
              <View style={styles.row}>
                <Pressable
                  onPress={handleReadingSubmit}
                  disabled={!input.trim()}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    !input.trim() && styles.primaryButtonDisabled,
                    pressed && input.trim() && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Check</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setPhase('graded');
                  }}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryButtonText}>Show answer</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.answerBlock}>
              <Text
                style={[
                  styles.answerVerdict,
                  { color: readingCorrect ? Colors.wordFamiliarText : Colors.wordWritingText },
                ]}
              >
                {input.trim()
                  ? readingCorrect
                    ? 'Correct'
                    : `Not quite — you wrote “${input.trim()}”`
                  : 'Answer'}
              </Text>
              <Text style={styles.answerPinyin}>{current.pinyin}</Text>
              {current.english ? (
                <Text style={styles.answerEnglish}>{current.english}</Text>
              ) : null}
              <TtsButton text={current.character} size={28} />
              <LevelPicker onPick={handleLevelPick} />
            </View>
          )}
        </View>
      ) : (
        <View style={styles.body}>
          {!(phase === 'prompt' && revealed) && (
            <>
              <Text style={styles.bigPinyin}>{current.pinyin}</Text>
              {current.english ? (
                <Text style={styles.englishCue}>{current.english}</Text>
              ) : null}
              <TtsButton text={current.character} size={26} />
            </>
          )}

          {phase === 'prompt' ? (
            <>
              <View style={[styles.gifContainer, { height: revealed ? gifSize + (codepoints.length > 1 ? 20 : 0) : 50 }]}>
                {revealed ? (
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
                    style={{ width: gifSize, height: gifSize }}
                    renderItem={({ item }) => (
                      <View style={{ width: gifSize, height: gifSize, alignItems: 'center', justifyContent: 'center' }}>
                        <StrokeOrderSvg codepoint={item} size={gifSize} />
                      </View>
                    )}
                  />
                ) : (
                  <Pressable
                    onPress={handleWritingReveal}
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
                style={[styles.charInput, writingMatch && styles.charInputMatch]}
                autoCorrect={false}
                autoCapitalize="none"
                onSubmitEditing={handleWritingSubmit}
                returnKeyType="done"
              />
              <View style={styles.row}>
                <Pressable
                  onPress={handleWritingSubmit}
                  disabled={!writingMatch}
                  style={({ pressed }) => [
                    styles.primaryButton,
                    !writingMatch && styles.primaryButtonDisabled,
                    pressed && writingMatch && styles.pressed,
                  ]}
                >
                  <Text style={styles.primaryButtonText}>Submit ✓</Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    Keyboard.dismiss();
                    setPhase('graded');
                  }}
                  style={({ pressed }) => [styles.secondaryButton, pressed && styles.pressed]}
                >
                  <Text style={styles.secondaryButtonText}>Skip</Text>
                </Pressable>
              </View>
            </>
          ) : (
            <View style={styles.answerBlock}>
              <Text style={styles.bigChinese}>{current.character}</Text>
              <LevelPicker onPick={handleLevelPick} />
            </View>
          )}
        </View>
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  loading: {
    flex: 1, backgroundColor: Colors.background,
    justifyContent: 'center', alignItems: 'center',
  },
  emptyState: {
    flex: 1, alignItems: 'center', justifyContent: 'center',
    padding: 32, gap: 12,
  },
  emptyTitle: { fontSize: 20, fontWeight: '600', color: Colors.text, textAlign: 'center' },
  emptyBody: {
    fontSize: 14, color: Colors.textSecondary, textAlign: 'center', lineHeight: 20,
    marginBottom: 12,
  },
  headerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 8,
    gap: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: Colors.border,
  },
  headerCount: { flex: 1, fontSize: 13, color: Colors.textSecondary, fontWeight: '500' },
  newBadge: {
    backgroundColor: Colors.primary, paddingHorizontal: 8, paddingVertical: 2, borderRadius: 10,
  },
  newBadgeText: { color: Colors.textLight, fontSize: 11, fontWeight: '700' },
  body: {
    flex: 1, padding: 24,
    alignItems: 'center', gap: 14,
  },
  bigChinese: {
    fontSize: 96, fontWeight: '700', color: Colors.text, lineHeight: 110,
  },
  bigPinyin: {
    fontSize: 36, fontWeight: '700', color: Colors.text,
  },
  englishCue: {
    fontSize: 17, color: Colors.textSecondary, textAlign: 'center',
  },
  pinyinInput: {
    width: '100%',
    borderWidth: 1, borderColor: Colors.border, borderRadius: 8,
    paddingHorizontal: 14, paddingVertical: 12,
    fontSize: 20, color: Colors.text, textAlign: 'center',
    backgroundColor: Colors.surface,
    marginTop: 8,
  },
  charInput: {
    width: '100%',
    borderWidth: 1, borderColor: Colors.border, borderRadius: 8,
    paddingHorizontal: 12, paddingVertical: 10,
    fontSize: 26, color: Colors.text, textAlign: 'center',
    backgroundColor: Colors.surface,
  },
  charInputMatch: {
    borderColor: Colors.wordFamiliarText,
    backgroundColor: '#E8F5E9',
  },
  row: { flexDirection: 'row', gap: 10 },
  primaryButton: {
    backgroundColor: Colors.primary,
    paddingVertical: 12, paddingHorizontal: 24, borderRadius: 8,
    minWidth: 140, alignItems: 'center',
  },
  primaryButtonDisabled: { opacity: 0.5 },
  primaryButtonText: { color: Colors.textLight, fontSize: 15, fontWeight: '600' },
  secondaryButton: {
    backgroundColor: Colors.translationBg,
    borderWidth: 1, borderColor: Colors.border,
    paddingVertical: 12, paddingHorizontal: 18, borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: { color: Colors.text, fontSize: 15, fontWeight: '600' },
  answerBlock: { width: '100%', alignItems: 'center', gap: 10 },
  answerVerdict: { fontSize: 18, fontWeight: '700' },
  answerPinyin: { fontSize: 30, fontWeight: '600', color: Colors.text },
  answerEnglish: { fontSize: 16, color: Colors.textSecondary, textAlign: 'center' },
  gifContainer: { alignItems: 'center', justifyContent: 'center', marginTop: 4 },
  revealButton: {
    flexDirection: 'row', alignItems: 'center', gap: 6,
    paddingVertical: 10, paddingHorizontal: 16, borderRadius: 8,
    borderWidth: 1, borderColor: Colors.border,
    backgroundColor: Colors.translationBg,
  },
  revealButtonText: { color: Colors.primary, fontSize: 14, fontWeight: '600' },
  levelPicker: { width: '100%', gap: 8, marginTop: 12 },
  levelPickerHeader: {
    fontSize: 14, fontWeight: '600', color: Colors.textSecondary, textAlign: 'center',
  },
  levelButtonsRow: { flexDirection: 'row', gap: 8 },
  levelButton: {
    flex: 1, alignItems: 'center', gap: 4,
    paddingVertical: 12, paddingHorizontal: 6,
    borderRadius: 8, borderWidth: 2,
    backgroundColor: Colors.surface,
  },
  levelButtonNumber: { fontSize: 14, fontWeight: '700' },
  levelButtonLabel: { fontSize: 11, color: Colors.textSecondary, textAlign: 'center' },
  pressed: { opacity: 0.6 },
});

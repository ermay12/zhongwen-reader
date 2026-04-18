import { strokeOrderSvgs } from '@/assets/svgs-still';
import TtsButton from '@/components/TtsButton';
import { Colors } from '@/constants/theme';
import { Word } from '@/types/story';
import { Ionicons } from '@expo/vector-icons';
import { Asset } from 'expo-asset';
import * as FileSystem from 'expo-file-system/legacy';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  FlatList,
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
import { SvgXml } from 'react-native-svg';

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

const svgCache = new Map<number, string>();

// react-native-svg doesn't apply CSS rules defined inside <style> blocks, so we
// inline class-based fills as attributes and strip the <style> block. Also
// converts inline `style="transform: …"` on text elements to the `transform`
// attribute (with transform-origin baked in).
function inlineSvgStyles(xml: string): string {
  // Collect `.className { fill: #xxx; }` rules from <style>.
  const classFill: Record<string, string> = {};
  // Collect a `text { … }` rule's key/value pairs.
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

  // Strip all <style> blocks.
  xml = xml.replace(/<style[^>]*>[\s\S]*?<\/style>/g, '');

  // Replace `class="strokeN"` with `fill="#..."` on paths.
  xml = xml.replace(/class="([^"]+)"/g, (full, cls: string) => {
    const fill = classFill[cls];
    return fill ? `fill="${fill}"` : '';
  });

  // Text elements: add fill/stroke/font from the `text { … }` CSS rule, and
  // convert inline `style="transform-origin:Xpx Ypx; transform:scale(1,-1);"`
  // into a transform attribute with the origin baked in.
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
    // Translate CSS font/fill/stroke into SVG attribute names.
    const attrMap: Record<string, string> = {
      'font-family': 'font-family',
      'font-size': 'font-size',
      'font-weight': 'font-weight',
      fill: 'fill',
      stroke: 'stroke',
      'stroke-width': 'stroke-width',
      'stroke-linecap': 'stroke-linecap',
      'stroke-linejoin': 'stroke-linejoin',
      'paint-order': 'paint-order',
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
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const cached = svgCache.get(codepoint);
    if (cached) {
      setXml(cached);
      setError(null);
      return;
    }
    const source = strokeOrderSvgs[codepoint];
    if (!source) {
      setXml(null);
      setError('missing');
      return;
    }
    (async () => {
      const log: string[] = [];
      const tryRead = async (label: string, fn: () => Promise<string>) => {
        try {
          const r = await fn();
          log.push(`${label}:ok`);
          return r;
        } catch (e: any) {
          log.push(`${label}:${e?.message ?? e}`);
          return null;
        }
      };
      try {
        const asset = Asset.fromModule(source);
        log.push(`pre:uri=${asset.uri} localUri=${asset.localUri}`);
        await asset.downloadAsync().catch((e: any) => log.push(`dl:${e?.message ?? e}`));
        log.push(`post:uri=${asset.uri} localUri=${asset.localUri}`);

        const uri = asset.localUri ?? asset.uri;
        if (!uri) throw new Error(`no uri | ${log.join(' | ')}`);

        let raw: string | null = null;
        if (!raw && (uri.startsWith('http://') || uri.startsWith('https://'))) {
          raw = await tryRead('fetch', async () => (await fetch(uri)).text());
        }
        if (!raw && uri.startsWith('file://')) {
          raw = await tryRead('fs-read', () => FileSystem.readAsStringAsync(uri));
        }
        if (!raw) {
          const dest = `${FileSystem.cacheDirectory}stroke-${codepoint}.svg`;
          raw = await tryRead('fs-dl', async () => {
            const res = await FileSystem.downloadAsync(uri, dest);
            return FileSystem.readAsStringAsync(res.uri);
          });
        }
        if (!raw) throw new Error(log.join(' | '));

        const text = inlineSvgStyles(raw);
        if (cancelled) return;
        svgCache.set(codepoint, text);
        setXml(text);
        setError(null);
      } catch (e: any) {
        if (cancelled) return;
        console.warn('[StrokeOrderSvg]', codepoint, e?.message ?? e);
        setError(e?.message ?? 'load failed');
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [codepoint]);

  if (!xml) {
    return (
      <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center', padding: 4 }}>
        <Text style={{ fontSize: size * 0.5, color: Colors.text }}>
          {String.fromCodePoint(codepoint)}
        </Text>
        {error && (
          <Text style={{ fontSize: 9, color: Colors.textSecondary, textAlign: 'center' }} numberOfLines={6}>
            {error}
          </Text>
        )}
      </View>
    );
  }

  return <SvgXml xml={xml} width={size} height={size} />;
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
  //const gifSize = keyboardVisible
  //  ? Math.min(width - 140, 140)
  //  : Math.min(width - 96, 240);
  const gifSize = Math.min(width - 96, 240);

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
                      <StrokeOrderSvg codepoint={item} size={gifSize} />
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

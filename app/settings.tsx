import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { useState, useEffect } from 'react';
import { ActivityIndicator, FlatList, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

interface VoiceOption {
  identifier: string | null;
  name: string;
  language: string;
  quality: string;
}

const SYSTEM_DEFAULT: VoiceOption = {
  identifier: null,
  name: 'System Default',
  language: 'zh-CN',
  quality: '',
};

const RATE_MIN = 0.1;
const RATE_MAX = 1.0;
const RATE_STEP = 0.05;

const FONT_MIN = 12;
const FONT_MAX = 32;
const FONT_STEP = 2;

const FAMILIAR_MIN = 0;
const FAMILIAR_MAX = 20;
const FAMILIAR_STEP = 1;

function roundRate(value: number): number {
  return Math.round(value * 100) / 100;
}

export default function SettingsScreen() {
  const { settings, setSetting } = useSettings();
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [voicesExpanded, setVoicesExpanded] = useState(false);
  const [apiKeyVisible, setApiKeyVisible] = useState(false);
  const [elevenLabsKeyVisible, setElevenLabsKeyVisible] = useState(false);

  useEffect(() => {
    async function loadVoices(retries = 2) {
      for (let i = 0; i < retries; i++) {
        const available = await Speech.getAvailableVoicesAsync();
        const chinese = available
          .filter((v) => v.language.startsWith('zh'))
          .sort((a, b) => {
            if (a.quality !== b.quality) return a.quality === 'Enhanced' ? -1 : 1;
            return a.name.localeCompare(b.name);
          })
          .map((v) => ({
            identifier: v.identifier,
            name: v.name,
            language: v.language,
            quality: v.quality === 'Enhanced' ? 'Enhanced' : '',
          }));

        if (chinese.length > 0 || i === retries - 1) {
          setVoices([SYSTEM_DEFAULT, ...chinese]);
          setLoading(false);
          return;
        }
        // Retry after delay (Android TTS may not be ready)
        await new Promise((r) => setTimeout(r, 500));
      }
    }
    loadVoices();
  }, []);

  const handleSelectVoice = (voice: VoiceOption) => {
    setSetting('ttsVoiceIdentifier', voice.identifier);
    Speech.stop();
    Speech.speak('你好', {
      language: 'zh-CN',
      rate: 0.8,
      ...(voice.identifier ? { voice: voice.identifier } : {}),
    });
  };

  const decrementRate = () => {
    const next = roundRate(settings.sentencePlaybackRate - RATE_STEP);
    if (next >= RATE_MIN) setSetting('sentencePlaybackRate', next);
  };

  const incrementRate = () => {
    const next = roundRate(settings.sentencePlaybackRate + RATE_STEP);
    if (next <= RATE_MAX) setSetting('sentencePlaybackRate', next);
  };

  const selectedVoiceName =
    voices.find((v) => v.identifier === settings.ttsVoiceIdentifier)?.name ?? 'System Default';

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  return (
    <SafeAreaView style={styles.container} edges={['bottom']}>
    <ScrollView style={styles.scrollView} contentContainerStyle={styles.content}>
      {/* Sentence Playback Speed */}
      <Text style={styles.sectionHeader}>Sentence Playback Speed</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={decrementRate}
            disabled={roundRate(settings.sentencePlaybackRate) <= RATE_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              roundRate(settings.sentencePlaybackRate) <= RATE_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={roundRate(settings.sentencePlaybackRate) <= RATE_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentencePlaybackRate.toFixed(2)}x</Text>
            <Text style={styles.stepperLabel}>
              {settings.sentencePlaybackRate <= 0.15
                ? 'Very Slow'
                : settings.sentencePlaybackRate <= 0.35
                  ? 'Slow'
                  : settings.sentencePlaybackRate <= 0.55
                    ? 'Normal'
                    : settings.sentencePlaybackRate <= 0.8
                      ? 'Fast'
                      : 'Very Fast'}
            </Text>
          </View>

          <Pressable
            onPress={incrementRate}
            disabled={roundRate(settings.sentencePlaybackRate) >= RATE_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              roundRate(settings.sentencePlaybackRate) >= RATE_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={roundRate(settings.sentencePlaybackRate) >= RATE_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
      </View>

      {/* Sentence Font Size */}
      <Text style={styles.sectionHeader}>Sentence Font Size</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => {
              const next = settings.sentenceFontSize - FONT_STEP;
              if (next >= FONT_MIN) setSetting('sentenceFontSize', next);
            }}
            disabled={settings.sentenceFontSize <= FONT_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.sentenceFontSize <= FONT_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={settings.sentenceFontSize <= FONT_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>{settings.sentenceFontSize}pt</Text>
            <Text style={[styles.stepperPreview, { fontSize: settings.sentenceFontSize }]}>Āa</Text>
          </View>

          <Pressable
            onPress={() => {
              const next = settings.sentenceFontSize + FONT_STEP;
              if (next <= FONT_MAX) setSetting('sentenceFontSize', next);
            }}
            disabled={settings.sentenceFontSize >= FONT_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.sentenceFontSize >= FONT_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={settings.sentenceFontSize >= FONT_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
      </View>

      {/* Familiar Word Threshold */}
      <Text style={styles.sectionHeader}>Familiar Word Threshold</Text>
      <View style={styles.card}>
        <View style={styles.stepperRow}>
          <Pressable
            onPress={() => {
              const next = settings.familiarThreshold - FAMILIAR_STEP;
              if (next >= FAMILIAR_MIN) setSetting('familiarThreshold', next);
            }}
            disabled={settings.familiarThreshold <= FAMILIAR_MIN}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.familiarThreshold <= FAMILIAR_MIN && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="remove"
              size={20}
              color={settings.familiarThreshold <= FAMILIAR_MIN ? Colors.border : Colors.primary}
            />
          </Pressable>

          <View style={styles.stepperDisplay}>
            <Text style={styles.stepperValue}>
              {settings.familiarThreshold === 0 ? 'Off' : settings.familiarThreshold}
            </Text>
            <Text style={styles.stepperLabel}>
              {settings.familiarThreshold === 0
                ? 'Disabled'
                : `sentence${settings.familiarThreshold === 1 ? '' : 's'} seen`}
            </Text>
          </View>

          <Pressable
            onPress={() => {
              const next = settings.familiarThreshold + FAMILIAR_STEP;
              if (next <= FAMILIAR_MAX) setSetting('familiarThreshold', next);
            }}
            disabled={settings.familiarThreshold >= FAMILIAR_MAX}
            style={({ pressed }) => [
              styles.stepperButton,
              pressed && styles.stepperPressed,
              settings.familiarThreshold >= FAMILIAR_MAX && styles.stepperDisabled,
            ]}
          >
            <Ionicons
              name="add"
              size={20}
              color={settings.familiarThreshold >= FAMILIAR_MAX ? Colors.border : Colors.primary}
            />
          </Pressable>
        </View>
        <Text style={styles.familiarHint}>
          Learning words turn green after appearing in this many sentences
        </Text>
      </View>

      {/* Claude API Key */}
      <Text style={styles.sectionHeader}>Claude API Key</Text>
      <View style={styles.card}>
        <View style={styles.apiKeyRow}>
          <TextInput
            style={styles.apiKeyInput}
            value={settings.claudeApiKey}
            onChangeText={(v) => setSetting('claudeApiKey', v)}
            placeholder="sk-ant-..."
            placeholderTextColor={Colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={!apiKeyVisible}
          />
          <Pressable
            onPress={() => setApiKeyVisible((prev) => !prev)}
            style={({ pressed }) => [styles.apiKeyEye, pressed && styles.pressed]}
          >
            <Ionicons
              name={apiKeyVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={Colors.textSecondary}
            />
          </Pressable>
        </View>
        <Text style={styles.familiarHint}>
          Used for generating custom stories. Stored only on this device.
        </Text>
      </View>

      {/* ElevenLabs API Key */}
      <Text style={styles.sectionHeader}>ElevenLabs API Key</Text>
      <View style={styles.card}>
        <View style={styles.apiKeyRow}>
          <TextInput
            style={styles.apiKeyInput}
            value={settings.elevenLabsApiKey}
            onChangeText={(v) => setSetting('elevenLabsApiKey', v)}
            placeholder="sk_..."
            placeholderTextColor={Colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
            secureTextEntry={!elevenLabsKeyVisible}
          />
          <Pressable
            onPress={() => setElevenLabsKeyVisible((prev) => !prev)}
            style={({ pressed }) => [styles.apiKeyEye, pressed && styles.pressed]}
          >
            <Ionicons
              name={elevenLabsKeyVisible ? 'eye-off-outline' : 'eye-outline'}
              size={20}
              color={Colors.textSecondary}
            />
          </Pressable>
        </View>
        <Text style={styles.familiarHint}>
          Optional. When set, you can generate per-sentence audio for stories and chapters.
        </Text>
      </View>

      {/* ElevenLabs Voice ID */}
      <Text style={styles.sectionHeader}>ElevenLabs Voice ID</Text>
      <View style={styles.card}>
        <View style={styles.apiKeyRow}>
          <TextInput
            style={styles.apiKeyInput}
            value={settings.elevenLabsVoiceId}
            onChangeText={(v) => setSetting('elevenLabsVoiceId', v.trim())}
            placeholder="W8lBaQb9YIoddhxfQNLP"
            placeholderTextColor={Colors.textSecondary}
            autoCapitalize="none"
            autoCorrect={false}
          />
        </View>
        <Text style={styles.familiarHint}>
          Default is Siqi Liu (Mandarin). Paste any ElevenLabs voice ID.
        </Text>
      </View>

      {/* Voice Selection */}
      <Text style={styles.sectionHeader}>Text-to-Speech Voice</Text>
      <View style={styles.card}>
        <Pressable
          onPress={() => setVoicesExpanded((prev) => !prev)}
          style={({ pressed }) => [styles.collapsibleHeader, pressed && styles.pressed]}
        >
          <View style={styles.collapsibleHeaderText}>
            <Text style={styles.selectedVoiceLabel}>{selectedVoiceName}</Text>
          </View>
          <Ionicons
            name={voicesExpanded ? 'chevron-up' : 'chevron-down'}
            size={20}
            color={Colors.textSecondary}
          />
        </Pressable>

        {voicesExpanded && (
          <FlatList
            data={voices}
            scrollEnabled={false}
            keyExtractor={(item) => item.identifier ?? 'default'}
            renderItem={({ item }) => {
              const isSelected = settings.ttsVoiceIdentifier === item.identifier;
              return (
                <Pressable
                  onPress={() => handleSelectVoice(item)}
                  style={({ pressed }) => [styles.voiceRow, pressed && styles.pressed]}
                >
                  <View style={styles.voiceInfo}>
                    <Text style={[styles.voiceName, isSelected && styles.voiceNameSelected]}>
                      {item.name}
                    </Text>
                    <View style={styles.voiceMeta}>
                      <Text style={styles.voiceLanguage}>{item.language}</Text>
                      {item.quality !== '' && (
                        <Text style={styles.voiceQuality}>{item.quality}</Text>
                      )}
                    </View>
                  </View>
                  {isSelected && (
                    <Ionicons name="checkmark" size={20} color={Colors.primary} />
                  )}
                </Pressable>
              );
            }}
          />
        )}
      </View>
    </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scrollView: {
    flex: 1,
  },
  content: {
    paddingBottom: 24,
  },
  centered: {
    flex: 1,
    backgroundColor: Colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingHorizontal: 16,
    paddingTop: 24,
    paddingBottom: 8,
  },
  card: {
    backgroundColor: Colors.surface,
    marginHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    overflow: 'hidden',
  },
  pressed: {
    opacity: 0.7,
  },

  // Stepper
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
    paddingHorizontal: 16,
    gap: 20,
  },
  stepperButton: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperPressed: {
    backgroundColor: Colors.translationBg,
  },
  stepperDisabled: {
    borderColor: Colors.border,
  },
  stepperDisplay: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperValue: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  stepperLabel: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  stepperPreview: {
    color: Colors.text,
    marginTop: 4,
  },
  familiarHint: {
    fontSize: 13,
    color: Colors.textSecondary,
    textAlign: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },

  // Collapsible voice header
  collapsibleHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    paddingHorizontal: 16,
  },
  collapsibleHeaderText: {
    flex: 1,
  },
  selectedVoiceLabel: {
    fontSize: 16,
    fontWeight: '500',
    color: Colors.text,
  },

  // Voice list
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
  },
  voiceInfo: {
    flex: 1,
  },
  voiceName: {
    fontSize: 15,
    color: Colors.text,
  },
  voiceNameSelected: {
    fontWeight: '600',
    color: Colors.primary,
  },
  voiceMeta: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 2,
  },
  voiceLanguage: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  voiceQuality: {
    fontSize: 13,
    color: Colors.primary,
    fontWeight: '500',
  },

  apiKeyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 12,
    gap: 8,
  },
  apiKeyInput: {
    flex: 1,
    fontSize: 15,
    color: Colors.text,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    backgroundColor: Colors.background,
  },
  apiKeyEye: {
    padding: 8,
  },
});

import { Colors } from '@/constants/theme';
import { useSettings } from '@/hooks/useSettings';
import { Ionicons } from '@expo/vector-icons';
import * as Speech from 'expo-speech';
import { useEffect, useState } from 'react';
import { ActivityIndicator, FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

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

export default function SettingsScreen() {
  const { settings, setSetting } = useSettings();
  const [voices, setVoices] = useState<VoiceOption[]>([]);
  const [loading, setLoading] = useState(true);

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

  const handleSelect = (voice: VoiceOption) => {
    setSetting('ttsVoiceIdentifier', voice.identifier);
    Speech.stop();
    Speech.speak('你好', {
      language: 'zh-CN',
      rate: 0.8,
      ...(voice.identifier ? { voice: voice.identifier } : {}),
    });
  };

  if (loading) {
    return (
      <View style={styles.centered}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const RATE_OPTIONS = [
    { label: 'Very Slow', value: 0.1 },
    { label: 'Slow', value: 0.3 },
    { label: 'Normal', value: 0.5 },
    { label: 'Fast', value: 0.8 },
    { label: 'Very Fast', value: 1.0 },
  ];

  return (
    <View style={styles.container}>
      <Text style={styles.sectionHeader}>Sentence Playback Speed</Text>
      <View style={styles.rateRow}>
        {RATE_OPTIONS.map((opt) => {
          const isSelected = settings.sentencePlaybackRate === opt.value;
          return (
            <Pressable
              key={opt.value}
              onPress={() => setSetting('sentencePlaybackRate', opt.value)}
              style={[styles.rateChip, isSelected && styles.rateChipSelected]}
            >
              <Text style={[styles.rateChipText, isSelected && styles.rateChipTextSelected]}>
                {opt.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <Text style={styles.sectionHeader}>Text-to-Speech Voice</Text>
      <FlatList
        data={voices}
        keyExtractor={(item) => item.identifier ?? 'default'}
        renderItem={({ item }) => {
          const isSelected = settings.ttsVoiceIdentifier === item.identifier;
          return (
            <Pressable
              onPress={() => handleSelect(item)}
              style={({ pressed }) => [styles.voiceRow, pressed && styles.pressed]}
            >
              <View style={styles.voiceInfo}>
                <Text style={styles.voiceName}>{item.name}</Text>
                <View style={styles.voiceMeta}>
                  <Text style={styles.voiceLanguage}>{item.language}</Text>
                  {item.quality !== '' && (
                    <Text style={styles.voiceQuality}>{item.quality}</Text>
                  )}
                </View>
              </View>
              {isSelected && (
                <Ionicons name="checkmark" size={22} color={Colors.primary} />
              )}
            </Pressable>
          );
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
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
    paddingTop: 20,
    paddingBottom: 8,
  },
  voiceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    paddingVertical: 14,
    paddingHorizontal: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  pressed: {
    opacity: 0.7,
  },
  voiceInfo: {
    flex: 1,
  },
  voiceName: {
    fontSize: 16,
    color: Colors.text,
    fontWeight: '500',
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
  rateRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  rateChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 20,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rateChipSelected: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  rateChipText: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
  },
  rateChipTextSelected: {
    color: '#fff',
  },
});

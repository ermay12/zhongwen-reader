import { Colors } from '@/constants/theme';
import {
  loadCatalog,
  MODEL_ROLES,
  ModelInfo,
  ModelRole,
  priceLabel,
  searchModels,
} from '@/lib/models';
import { Ionicons } from '@expo/vector-icons';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  SectionList,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';

interface ModelPickerModalProps {
  /** Which setting is being changed; null hides the picker. */
  role: ModelRole | null;
  /** The model in use now, whether chosen or defaulted. */
  selectedId: string;
  onSelect: (id: string) => void;
  onClose: () => void;
}

interface Row {
  id: string;
  name: string;
  detail: string;
  price?: string;
}

/**
 * Full-screen, searchable list of OpenRouter models. Recommended models sit on
 * top and are usable even when the catalog can't be loaded.
 */
export default function ModelPickerModal({
  role,
  selectedId,
  onSelect,
  onClose,
}: ModelPickerModalProps) {
  return (
    <Modal visible={role !== null} animationType="slide" onRequestClose={onClose}>
      {/* A Modal is a separate native window, so it needs its own insets. */}
      <SafeAreaProvider>
        {role && (
          <Picker role={role} selectedId={selectedId} onSelect={onSelect} onClose={onClose} />
        )}
      </SafeAreaProvider>
    </Modal>
  );
}

function Picker({
  role,
  selectedId,
  onSelect,
  onClose,
}: Omit<ModelPickerModalProps, 'role'> & { role: ModelRole }) {
  const { title, description, defaultModel, recommended } = MODEL_ROLES[role];
  const [query, setQuery] = useState('');
  const [models, setModels] = useState<ModelInfo[] | null>(null);
  const [failed, setFailed] = useState(false);

  const load = useCallback(() => {
    setFailed(false);
    loadCatalog().then(setModels, () => setFailed(true));
  }, []);
  useEffect(load, [load]);

  const sections = useMemo(() => {
    const found = searchModels(models ?? [], query);
    const all = {
      title: query.trim() ? `${found.length} found` : 'All models, newest first',
      data: found.map<Row>((m) => ({
        id: m.id,
        name: m.name,
        detail: m.id,
        price: priceLabel(m),
      })),
    };
    if (query.trim()) return [all];

    const byId = new Map((models ?? []).map((m) => [m.id, m]));
    const top = {
      title: 'Recommended',
      data: recommended.map<Row>((r) => {
        const info = byId.get(r.id);
        return {
          id: r.id,
          name: r.name,
          detail: r.id === defaultModel ? `Default. ${r.note}` : r.note,
          price: info && priceLabel(info),
        };
      }),
    };
    return models ? [top, all] : [top];
  }, [defaultModel, models, query, recommended]);

  return (
    <SafeAreaView style={styles.container}>
      <View style={styles.header}>
        <View style={styles.headerText}>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.subtitle}>{description}</Text>
        </View>
        <Pressable onPress={onClose} hitSlop={8} accessibilityLabel="Close">
          <Ionicons name="close" size={24} color={Colors.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.searchBox}>
        <Ionicons name="search" size={18} color={Colors.textSecondary} />
        <TextInput
          style={styles.searchInput}
          value={query}
          onChangeText={setQuery}
          placeholder="Search by name or company"
          placeholderTextColor={Colors.textSecondary}
          autoCapitalize="none"
          autoCorrect={false}
          returnKeyType="search"
        />
        {query !== '' && (
          <Pressable onPress={() => setQuery('')} hitSlop={8} accessibilityLabel="Clear search">
            <Ionicons name="close-circle" size={18} color={Colors.textSecondary} />
          </Pressable>
        )}
      </View>

      <KeyboardAvoidingView
        style={styles.listArea}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <SectionList
          sections={sections}
          // The same model can be both recommended and in the full list.
          keyExtractor={(item, index) => `${item.id}#${index}`}
          keyboardShouldPersistTaps="handled"
          stickySectionHeadersEnabled={false}
          contentContainerStyle={styles.listContent}
          renderSectionHeader={({ section }) => (
            <Text style={styles.sectionHeader}>{section.title}</Text>
          )}
          renderItem={({ item }) => {
            const selected = item.id === selectedId;
            return (
              <Pressable
                onPress={() => onSelect(item.id)}
                style={({ pressed }) => [
                  styles.row,
                  selected && styles.rowSelected,
                  pressed && styles.pressed,
                ]}
                accessibilityState={{ selected }}
              >
                <View style={styles.rowText}>
                  <Text style={[styles.name, selected && styles.nameSelected]}>{item.name}</Text>
                  <Text style={styles.detail}>{item.detail}</Text>
                  {item.price && <Text style={styles.price}>{item.price}</Text>}
                </View>
                {selected && <Ionicons name="checkmark" size={20} color={Colors.primary} />}
              </Pressable>
            );
          }}
          ListFooterComponent={
            failed ? (
              <View style={styles.footer}>
                <Text style={styles.footerText}>
                  Could not load the model list. Check your connection.
                </Text>
                <Pressable onPress={load} style={({ pressed }) => pressed && styles.pressed}>
                  <Text style={styles.retry}>Try again</Text>
                </Pressable>
              </View>
            ) : !models ? (
              <ActivityIndicator style={styles.footer} color={Colors.primary} />
            ) : null
          }
        />
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 12,
  },
  headerText: {
    flex: 1,
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    color: Colors.text,
  },
  subtitle: {
    fontSize: 14,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: 16,
    paddingHorizontal: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    backgroundColor: Colors.surface,
  },
  searchInput: {
    flex: 1,
    fontSize: 16,
    color: Colors.text,
    paddingVertical: 12,
  },
  listArea: {
    flex: 1,
  },
  listContent: {
    paddingBottom: 24,
  },
  sectionHeader: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.textSecondary,
    paddingHorizontal: 16,
    paddingTop: 20,
    paddingBottom: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  rowSelected: {
    backgroundColor: Colors.translationBg,
  },
  rowText: {
    flex: 1,
  },
  name: {
    fontSize: 16,
    color: Colors.text,
  },
  nameSelected: {
    fontWeight: '600',
    color: Colors.primary,
  },
  detail: {
    fontSize: 13,
    color: Colors.textSecondary,
    marginTop: 2,
  },
  price: {
    fontSize: 13,
    color: Colors.text,
    marginTop: 2,
  },
  pressed: {
    opacity: 0.7,
  },
  footer: {
    alignItems: 'center',
    gap: 8,
    padding: 24,
  },
  footerText: {
    fontSize: 14,
    color: Colors.textSecondary,
    textAlign: 'center',
  },
  retry: {
    fontSize: 15,
    fontWeight: '600',
    color: Colors.primary,
  },
});

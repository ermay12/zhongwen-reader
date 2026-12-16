import { makeStyles, useColors } from '@/hooks/useTheme';
import { Ionicons } from '@expo/vector-icons';
import React, { useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

interface CreateMenuFabProps {
  onCreateStory: () => void;
  onCreateBook: () => void;
}

/**
 * Speed-dial floating action button. Tap the "+" to fan out the action list;
 * the icon flips to "×" while open. Tapping the backdrop or any action closes
 * the menu before the action's handler fires.
 */
export default function CreateMenuFab({
  onCreateStory,
  onCreateBook,
}: CreateMenuFabProps) {
  const colors = useColors();
  const styles = useStyles();
  const [open, setOpen] = useState(false);
  const close = () => setOpen(false);
  const wrap = (handler: () => void) => () => {
    close();
    handler();
  };

  return (
    <>
      {open && <Pressable style={StyleSheet.absoluteFill} onPress={close} />}
      {open && (
        <View style={styles.actions} pointerEvents="box-none">
          <FabAction
            label="Create a story"
            icon="document-text"
            onPress={wrap(onCreateStory)}
          />
          <FabAction label="Create a book" icon="book" onPress={wrap(onCreateBook)} />
        </View>
      )}
      <Pressable
        onPress={() => setOpen((o) => !o)}
        style={({ pressed }) => [styles.fab, pressed && styles.fabPressed]}
        accessibilityLabel={open ? 'Close create menu' : 'Open create menu'}
      >
        <Ionicons name={open ? 'close' : 'add'} size={30} color={colors.textLight} />
      </Pressable>
    </>
  );
}

function FabAction({
  label,
  icon,
  onPress,
}: {
  label: string;
  icon: React.ComponentProps<typeof Ionicons>['name'];
  onPress: () => void;
}) {
  const colors = useColors();
  const styles = useStyles();
  return (
    <Pressable onPress={onPress} style={styles.actionRow}>
      <View style={styles.actionLabel}>
        <Text style={styles.actionLabelText}>{label}</Text>
      </View>
      <View style={styles.actionButton}>
        <Ionicons name={icon} size={22} color={colors.textLight} />
      </View>
    </Pressable>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  fab: {
    position: 'absolute',
    right: 20,
    bottom: 20,
    width: 56,
    height: 56,
    borderRadius: 28,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 6,
  },
  fabPressed: {
    opacity: 0.8,
  },
  actions: {
    position: 'absolute',
    right: 20,
    bottom: 88,
    alignItems: 'flex-end',
    gap: 12,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  actionLabel: {
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.15,
    shadowRadius: 3,
    elevation: 2,
  },
  actionLabelText: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.text,
  },
  actionButton: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.2,
    shadowRadius: 4,
    elevation: 4,
  },
}));

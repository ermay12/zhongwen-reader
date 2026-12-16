import { makeStyles, useColors } from '@/hooks/useTheme';
import { Ionicons } from '@expo/vector-icons';
import React from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';

interface ModalCardProps {
  visible: boolean;
  onRequestClose: () => void;
  title: string;
  /** When true, the close button is disabled and backdrop taps are ignored. */
  busy?: boolean;
  /** Wrap in KeyboardAvoidingView (default true). Disable for non-input modals. */
  keyboardAvoiding?: boolean;
  children: React.ReactNode;
}

/**
 * Standard modal shell used by the home-screen feature modals. Renders the
 * dimmed backdrop, centered card, and a header with title + close affordance.
 * Form widgets and per-modal styles live in `sharedModalStyles.ts`.
 */
export default function ModalCard({
  visible,
  onRequestClose,
  title,
  busy = false,
  keyboardAvoiding = true,
  children,
}: ModalCardProps) {
  const colors = useColors();
  const styles = useStyles();
  const handleBackdropPress = busy ? undefined : onRequestClose;

  const body = (
    <>
      <Pressable style={StyleSheet.absoluteFill} onPress={handleBackdropPress} />
      <View style={styles.card}>
        <View style={styles.header}>
          <Text style={styles.title}>{title}</Text>
          <Pressable onPress={onRequestClose} disabled={busy} hitSlop={8}>
            <Ionicons
              name="close"
              size={22}
              color={busy ? colors.border : colors.textSecondary}
            />
          </Pressable>
        </View>
        {children}
      </View>
    </>
  );

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      onRequestClose={onRequestClose}
    >
      {keyboardAvoiding ? (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.backdrop}
        >
          {body}
        </KeyboardAvoidingView>
      ) : (
        <View style={styles.backdrop}>{body}</View>
      )}
    </Modal>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
  },
  card: {
    backgroundColor: colors.surface,
    borderRadius: 16,
    padding: 20,
    width: '100%',
    maxWidth: 420,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.2,
    shadowRadius: 8,
    elevation: 8,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 12,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
    color: colors.text,
  },
}));

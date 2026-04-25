import { StyleSheet } from 'react-native';
import { Colors } from '@/constants/theme';

/**
 * Form/button styles reused across the modals on the home screen
 * (CreateStoryModal, StartBookModal, ContinueBookModal). The Modal wrapper
 * itself lives in ModalCard.tsx — these are the inner widgets.
 */
export const sharedModalStyles = StyleSheet.create({
  textInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
    minHeight: 120,
    marginBottom: 12,
  },
  lengthRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 12,
  },
  lengthLabel: {
    fontSize: 14,
    color: Colors.text,
    fontWeight: '500',
    flex: 1,
  },
  lengthInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    color: Colors.text,
    backgroundColor: Colors.background,
    width: 64,
    textAlign: 'center',
  },
  lengthHint: {
    fontSize: 13,
    color: Colors.textSecondary,
  },
  centerBlock: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  statusText: {
    fontSize: 15,
    color: Colors.text,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: '#c0392b',
    marginBottom: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: Colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: Colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: Colors.translationBg,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: Colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  destructiveButton: {
    flex: 1,
    backgroundColor: '#c0392b',
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  destructiveButtonText: {
    color: Colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
});

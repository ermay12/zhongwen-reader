import { StyleSheet } from 'react-native';
import { makeStyles } from '@/hooks/useTheme';

/**
 * Form/button styles reused across the modals on the home screen
 * (CreateStoryModal, StartBookModal, ContinueBookModal). The Modal wrapper
 * itself lives in ModalCard.tsx — these are the inner widgets.
 */
export const useSharedModalStyles = makeStyles((colors) => StyleSheet.create({
  textInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    padding: 12,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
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
    color: colors.text,
    fontWeight: '500',
    flex: 1,
  },
  lengthInput: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingVertical: 6,
    paddingHorizontal: 10,
    fontSize: 15,
    color: colors.text,
    backgroundColor: colors.background,
    width: 64,
    textAlign: 'center',
  },
  lengthHint: {
    fontSize: 13,
    color: colors.textSecondary,
  },
  centerBlock: {
    alignItems: 'center',
    gap: 12,
    paddingVertical: 24,
  },
  statusText: {
    fontSize: 15,
    color: colors.text,
    textAlign: 'center',
  },
  errorText: {
    fontSize: 14,
    color: colors.dangerText,
    marginBottom: 12,
  },
  buttonRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 8,
  },
  primaryButton: {
    flex: 1,
    backgroundColor: colors.primary,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  primaryButtonText: {
    color: colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  secondaryButton: {
    flex: 1,
    backgroundColor: colors.translationBg,
    borderWidth: 1,
    borderColor: colors.border,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  secondaryButtonText: {
    color: colors.text,
    fontSize: 15,
    fontWeight: '600',
  },
  destructiveButton: {
    flex: 1,
    backgroundColor: colors.danger,
    paddingVertical: 12,
    borderRadius: 8,
    alignItems: 'center',
  },
  destructiveButtonText: {
    color: colors.textLight,
    fontSize: 15,
    fontWeight: '600',
  },
  pressed: {
    opacity: 0.7,
  },
}));

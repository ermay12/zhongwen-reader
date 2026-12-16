import { useColors } from '@/hooks/useTheme';
import { BookFlowState } from '@/hooks/useBookFlow';
import { audioProgressLabel } from '@/lib/audioProgress';
import React from 'react';
import { ActivityIndicator, Text, View } from 'react-native';
import { useSharedModalStyles } from './sharedModalStyles';

/**
 * Renders the in-progress phase of a book flow ("storyboard" or "chapter").
 * Returns null for non-progress states; the parent modal handles success/error/idle.
 */
export default function BookFlowProgress({ flow }: { flow: BookFlowState }) {
  const colors = useColors();
  const sharedModalStyles = useSharedModalStyles();
  if (flow.kind === 'storyboard') {
    return (
      <View style={sharedModalStyles.centerBlock}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={sharedModalStyles.statusText}>Outlining the storyboard…</Text>
      </View>
    );
  }
  if (flow.kind === 'chapter') {
    return (
      <View style={sharedModalStyles.centerBlock}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={sharedModalStyles.statusText}>
          {flow.tokenize
            ? `Tokenizing chapter ${flow.chapterNumber} (${flow.tokenize.current}/${flow.tokenize.total})…`
            : `Writing chapter ${flow.chapterNumber}…`}
        </Text>
      </View>
    );
  }
  if (flow.kind === 'audio') {
    return (
      <View style={sharedModalStyles.centerBlock}>
        <ActivityIndicator size="large" color={colors.tint} />
        <Text style={sharedModalStyles.statusText}>
          {`Chapter ${flow.chapterNumber}: ${audioProgressLabel(flow.audio).toLowerCase()}`}
        </Text>
      </View>
    );
  }
  return null;
}

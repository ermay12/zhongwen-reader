import { makeStyles } from '@/hooks/useTheme';
import React, { useRef, useState } from 'react';
import { PanResponder, StyleSheet, Text, View } from 'react-native';

interface SentenceSliderProps {
  currentIndex: number;
  totalCount: number;
  onIndexChange: (index: number) => void;
  onIndexCommit?: (index: number) => void;
}

const THUMB_SIZE = 20;
const TRACK_HEIGHT = 4;

export default function SentenceSlider({
  currentIndex,
  totalCount,
  onIndexChange,
  onIndexCommit,
}: SentenceSliderProps) {
  const styles = useStyles();
  const trackPageX = useRef(0);
  const trackWidthRef = useRef(0);
  const [trackWidth, setTrackWidth] = useState(0);
  const lastIndex = useRef(currentIndex);
  lastIndex.current = currentIndex;

  const onIndexChangeRef = useRef(onIndexChange);
  onIndexChangeRef.current = onIndexChange;
  const onIndexCommitRef = useRef(onIndexCommit);
  onIndexCommitRef.current = onIndexCommit;
  const totalCountRef = useRef(totalCount);
  totalCountRef.current = totalCount;

  const indexFromPageX = (pageX: number): number => {
    const x = pageX - trackPageX.current;
    const usableWidth = trackWidthRef.current - THUMB_SIZE;
    const ratio = Math.max(0, Math.min(1, (x - THUMB_SIZE / 2) / usableWidth));
    return Math.round(ratio * (totalCountRef.current - 1));
  };

  const panResponder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderGrant: (evt) => {
        const idx = indexFromPageX(evt.nativeEvent.pageX);
        if (idx !== lastIndex.current) onIndexChangeRef.current(idx);
      },
      onPanResponderMove: (evt) => {
        const idx = indexFromPageX(evt.nativeEvent.pageX);
        if (idx !== lastIndex.current) onIndexChangeRef.current(idx);
      },
      onPanResponderRelease: (evt) => {
        const idx = indexFromPageX(evt.nativeEvent.pageX);
        onIndexCommitRef.current?.(idx);
      },
      onPanResponderTerminate: () => {
        onIndexCommitRef.current?.(lastIndex.current);
      },
    }),
  ).current;

  const progress = totalCount > 1 ? currentIndex / (totalCount - 1) : 0;
  const usableWidth = trackWidth - THUMB_SIZE;
  const thumbLeft = usableWidth > 0 ? progress * usableWidth : 0;

  return (
    <View style={styles.container}>
      <View
        style={styles.trackHitArea}
        onLayout={(e) => {
          const w = e.nativeEvent.layout.width;
          trackWidthRef.current = w;
          setTrackWidth(w);
          e.target.measureInWindow((x: number) => {
            trackPageX.current = x;
          });
        }}
        {...panResponder.panHandlers}
      >
        {/* Background track */}
        <View style={styles.trackBg} />
        {/* Filled track */}
        <View style={[styles.trackFill, { width: thumbLeft + THUMB_SIZE / 2 }]} />
        {/* Thumb */}
        <View style={[styles.thumb, { left: thumbLeft }]} />
      </View>
      <Text style={styles.label}>
        {currentIndex + 1} / {totalCount}
      </Text>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingVertical: 10,
    gap: 12,
  },
  trackHitArea: {
    flex: 1,
    height: THUMB_SIZE + 12,
    justifyContent: 'center',
  },
  trackBg: {
    position: 'absolute',
    left: THUMB_SIZE / 2,
    right: THUMB_SIZE / 2,
    height: TRACK_HEIGHT,
    backgroundColor: colors.border,
    borderRadius: TRACK_HEIGHT / 2,
  },
  trackFill: {
    position: 'absolute',
    left: THUMB_SIZE / 2,
    height: TRACK_HEIGHT,
    backgroundColor: colors.tint,
    borderRadius: TRACK_HEIGHT / 2,
  },
  thumb: {
    position: 'absolute',
    width: THUMB_SIZE,
    height: THUMB_SIZE,
    borderRadius: THUMB_SIZE / 2,
    backgroundColor: colors.tint,
  },
  label: {
    fontSize: 14,
    fontWeight: '500',
    color: colors.textSecondary,
    minWidth: 48,
    textAlign: 'right',
  },
}));

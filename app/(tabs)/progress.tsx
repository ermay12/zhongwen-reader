import { makeStyles, useColors } from '@/hooks/useTheme';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { DailyProgress, useWordStore } from '@/hooks/useWordStore';
import { Ionicons } from '@expo/vector-icons';
import { useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';

/** Returns the last `count` dates as YYYY-MM-DD strings, oldest first. */
function getLastNDays(count: number): string[] {
  const days: string[] = [];
  const now = new Date();
  for (let i = count - 1; i >= 0; i--) {
    const d = new Date(now);
    d.setDate(d.getDate() - i);
    days.push(
      `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`,
    );
  }
  return days;
}

/** Format "2026-04-01" as "Apr 1" */
function formatDateLabel(dateStr: string): string {
  const [, month, day] = dateStr.split('-');
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[parseInt(month, 10) - 1]} ${parseInt(day, 10)}`;
}

const MIN_CHART_DAYS = 14;
const X_LABEL_COUNT = 7;
const BAR_MAX_HEIGHT = 160;
// Past this many columns the bars are thinner than their minimum width, so the
// row would overflow the card — switch to hairline bars with no gaps instead.
const DENSE_CHART_THRESHOLD = 40;

type ChartRange = 14 | 30 | 90 | 'all';

const RANGE_OPTIONS: { value: ChartRange; label: string }[] = [
  { value: 14, label: '14d' },
  { value: 30, label: '30d' },
  { value: 90, label: '90d' },
  { value: 'all', label: 'All' },
];

/** Number of days between two YYYY-MM-DD strings (inclusive of both endpoints = diff + 1). */
function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00');
  const db = new Date(b + 'T00:00:00');
  return Math.round((db.getTime() - da.getTime()) / (86400 * 1000)) + 1;
}

function chartDayCount(progress: DailyProgress, range: ChartRange): number {
  if (range !== 'all') return range;
  const allDates = Object.keys(progress).sort();
  const todayKey = getLastNDays(1)[0];
  if (allDates.length > 0 && allDates[0] < todayKey) {
    return Math.max(MIN_CHART_DAYS, daysBetween(allDates[0], todayKey));
  }
  return MIN_CHART_DAYS;
}

function rangeLabel(range: ChartRange, dayCount: number): string {
  return range === 'all' ? 'All Time' : `Last ${dayCount} Days`;
}

interface RangePickerProps {
  value: ChartRange;
  onChange: (range: ChartRange) => void;
}

function RangePicker({ value, onChange }: RangePickerProps) {
  const styles = useStyles();
  return (
    <View style={styles.rangeRow}>
      {RANGE_OPTIONS.map((option) => {
        const active = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            onPress={() => onChange(option.value)}
            style={({ pressed }) => [
              styles.rangeButton,
              active && styles.rangeButtonActive,
              pressed && styles.pressed,
            ]}
          >
            <Text style={[styles.rangeButtonText, active && styles.rangeButtonTextActive]}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

interface BarChartProps {
  progress: DailyProgress;
  dayCount: number;
  emptyLabel: string;
  barColor: string;
  barColorActive: string;
}

function BarChart({ progress, dayCount, emptyLabel, barColor, barColorActive }: BarChartProps) {
  const colors = useColors();
  const styles = useStyles();
  const days = getLastNDays(dayCount);
  const dense = days.length > DENSE_CHART_THRESHOLD;
  const values = days.map((d) => progress[d] ?? 0);

  const filled: number[] = [];
  let lastKnown = 0;
  for (let i = 0; i < days.length; i++) {
    if (values[i] > 0) {
      lastKnown = values[i];
    }
    filled.push(lastKnown);
  }

  const isEmpty = filled.every((v) => v === 0);
  const maxValue = Math.max(...filled, 1);

  const labelIndices = new Set<number>();
  for (let i = 0; i < X_LABEL_COUNT; i++) {
    labelIndices.add(Math.round((i * (days.length - 1)) / (X_LABEL_COUNT - 1)));
  }

  return (
    <View style={styles.chartCard}>
      {isEmpty ? (
        <View style={styles.emptyChart}>
          <Ionicons name="bar-chart-outline" size={48} color={colors.border} />
          <Text style={styles.emptyText}>{emptyLabel}</Text>
        </View>
      ) : (
        <>
          <View style={styles.yAxis}>
            <Text style={styles.yLabel}>{maxValue}</Text>
            <Text style={styles.yLabel}>{Math.round(maxValue / 2)}</Text>
            <Text style={styles.yLabel}>0</Text>
          </View>
          <View style={styles.chartArea}>
            <View style={[styles.barsContainer, dense && styles.barsContainerDense]}>
              {filled.map((val, i) => {
                const height = (val / maxValue) * BAR_MAX_HEIGHT;
                return (
                  <View key={days[i]} style={styles.barColumn}>
                    <View style={styles.barWrapper}>
                      <View
                        style={[
                          styles.bar,
                          dense && styles.barDense,
                          {
                            height: Math.max(height, val > 0 ? 4 : 0),
                            backgroundColor: i === days.length - 1 ? barColorActive : barColor,
                          },
                        ]}
                      />
                    </View>
                    <View style={styles.xLabelArea}>
                      {labelIndices.has(i) && (
                        <Text numberOfLines={1} style={styles.xLabel}>
                          {formatDateLabel(days[i])}
                        </Text>
                      )}
                    </View>
                  </View>
                );
              })}
            </View>
          </View>
        </>
      )}
    </View>
  );
}

export default function ProgressScreen() {
  const colors = useColors();
  const styles = useStyles();
  const {
    learnedCount,
    seenCount,
    dailyProgress,
    isLoaded: wordsLoaded,
  } = useWordStore();
  const {
    isLoaded: srsLoaded,
    readingLevel2PlusCount,
    writingLevel2PlusCount,
    dailyReading,
    dailyWriting,
  } = useSpacedRepetition();

  const [range, setRange] = useState<ChartRange>(30);

  if (!wordsLoaded || !srsLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={colors.tint} />
      </View>
    );
  }

  const wordsChartDays = chartDayCount(dailyProgress, range);
  const readingChartDays = chartDayCount(dailyReading, range);
  const writingChartDays = chartDayCount(dailyWriting, range);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="library" size={24} color={colors.tint} />
            <Text style={styles.statNumber}>{seenCount}</Text>
            <Text style={styles.statLabel}>Words seen</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="checkmark-circle" size={24} color={colors.wordSeen} />
            <Text style={styles.statNumber}>{learnedCount}</Text>
            <Text style={styles.statLabel}>Words learned</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="eye" size={24} color={colors.tint} />
            <Text style={styles.statNumber}>{readingLevel2PlusCount}</Text>
            <Text style={styles.statLabel}>Reading L2+</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="brush" size={24} color={colors.tint} />
            <Text style={styles.statNumber}>{writingLevel2PlusCount}</Text>
            <Text style={styles.statLabel}>Writing L2+</Text>
          </View>
        </View>

        <View style={styles.rangeSection}>
          <Text style={styles.rangeLabel}>Chart range</Text>
          <RangePicker value={range} onChange={setRange} />
        </View>

        <Text style={styles.sectionHeader}>
          Words Learned ({rangeLabel(range, wordsChartDays)})
        </Text>
        <BarChart
          progress={dailyProgress}
          dayCount={wordsChartDays}
          emptyLabel="Learn some words to see your progress!"
          barColor={colors.primaryLight}
          barColorActive={colors.tint}
        />

        <Text style={styles.sectionHeader}>
          Reading Level 2+ ({rangeLabel(range, readingChartDays)})
        </Text>
        <BarChart
          progress={dailyReading}
          dayCount={readingChartDays}
          emptyLabel="Practice reading hanzi to see your progress!"
          barColor={colors.primaryLight}
          barColorActive={colors.tint}
        />

        <Text style={styles.sectionHeader}>
          Writing Level 2+ ({rangeLabel(range, writingChartDays)})
        </Text>
        <BarChart
          progress={dailyWriting}
          dayCount={writingChartDays}
          emptyLabel="Practice writing hanzi to see your progress!"
          barColor={colors.primaryLight}
          barColorActive={colors.tint}
        />
      </ScrollView>
    </View>
  );
}

const useStyles = makeStyles((colors) => StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: colors.background,
    justifyContent: 'center',
    alignItems: 'center',
  },
  content: {
    padding: 16,
    paddingBottom: 32,
  },
  statsRow: {
    flexDirection: 'row',
    gap: 12,
    marginBottom: 8,
  },
  statCard: {
    flex: 1,
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '700',
    color: colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingTop: 24,
    paddingBottom: 8,
  },
  chartCard: {
    backgroundColor: colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    padding: 16,
    flexDirection: 'row',
  },
  emptyChart: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 40,
    gap: 12,
  },
  emptyText: {
    fontSize: 15,
    color: colors.textSecondary,
    textAlign: 'center',
  },
  yAxis: {
    width: 32,
    height: BAR_MAX_HEIGHT,
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginRight: 8,
  },
  yLabel: {
    fontSize: 11,
    color: colors.textSecondary,
  },
  chartArea: {
    flex: 1,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
  },
  barsContainerDense: {
    gap: 1,
  },
  rangeSection: {
    marginTop: 16,
    gap: 6,
  },
  rangeLabel: {
    fontSize: 12,
    color: colors.textSecondary,
    fontWeight: '500',
  },
  rangeRow: {
    flexDirection: 'row',
    gap: 8,
  },
  rangeButton: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
  },
  rangeButtonActive: {
    backgroundColor: colors.primary,
    borderColor: colors.primary,
  },
  rangeButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: colors.textSecondary,
  },
  rangeButtonTextActive: {
    color: colors.textLight,
  },
  pressed: {
    opacity: 0.6,
  },
  barColumn: {
    flex: 1,
    alignItems: 'center',
  },
  barWrapper: {
    height: BAR_MAX_HEIGHT,
    justifyContent: 'flex-end',
    width: '100%',
  },
  bar: {
    borderRadius: 3,
    width: '100%',
    minWidth: 6,
  },
  barDense: {
    minWidth: 1,
    borderRadius: 1,
  },
  xLabelArea: {
    width: '100%',
    height: 14,
    marginTop: 4,
    overflow: 'visible',
  },
  xLabel: {
    position: 'absolute',
    top: 0,
    left: '50%',
    width: 50,
    marginLeft: -25,
    textAlign: 'center',
    fontSize: 10,
    color: colors.textSecondary,
  },
}));

import { Colors } from '@/constants/theme';
import { useSpacedRepetition } from '@/hooks/useSpacedRepetition';
import { DailyProgress, useWordStore } from '@/hooks/useWordStore';
import { Ionicons } from '@expo/vector-icons';
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native';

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

/** Number of days between two YYYY-MM-DD strings (inclusive of both endpoints = diff + 1). */
function daysBetween(a: string, b: string): number {
  const da = new Date(a + 'T00:00:00');
  const db = new Date(b + 'T00:00:00');
  return Math.round((db.getTime() - da.getTime()) / (86400 * 1000)) + 1;
}

function chartDayCount(progress: DailyProgress): number {
  const allDates = Object.keys(progress).sort();
  const todayKey = getLastNDays(1)[0];
  if (allDates.length > 0 && allDates[0] < todayKey) {
    return Math.max(MIN_CHART_DAYS, daysBetween(allDates[0], todayKey));
  }
  return MIN_CHART_DAYS;
}

interface BarChartProps {
  progress: DailyProgress;
  emptyLabel: string;
  barColor: string;
  barColorActive: string;
}

function BarChart({ progress, emptyLabel, barColor, barColorActive }: BarChartProps) {
  const days = getLastNDays(chartDayCount(progress));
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
          <Ionicons name="bar-chart-outline" size={48} color={Colors.border} />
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
            <View style={styles.barsContainer}>
              {filled.map((val, i) => {
                const height = (val / maxValue) * BAR_MAX_HEIGHT;
                return (
                  <View key={days[i]} style={styles.barColumn}>
                    <View style={styles.barWrapper}>
                      <View
                        style={[
                          styles.bar,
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

  if (!wordsLoaded || !srsLoaded) {
    return (
      <View style={styles.loading}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  const wordsChartDays = chartDayCount(dailyProgress);
  const readingChartDays = chartDayCount(dailyReading);
  const writingChartDays = chartDayCount(dailyWriting);

  return (
    <View style={styles.container}>
      <ScrollView contentContainerStyle={styles.content}>
        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="library" size={24} color={Colors.primary} />
            <Text style={styles.statNumber}>{seenCount}</Text>
            <Text style={styles.statLabel}>Words seen</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="checkmark-circle" size={24} color="#F5C842" />
            <Text style={styles.statNumber}>{learnedCount}</Text>
            <Text style={styles.statLabel}>Words learned</Text>
          </View>
        </View>

        <View style={styles.statsRow}>
          <View style={styles.statCard}>
            <Ionicons name="eye" size={24} color={Colors.primary} />
            <Text style={styles.statNumber}>{readingLevel2PlusCount}</Text>
            <Text style={styles.statLabel}>Reading L2+</Text>
          </View>
          <View style={styles.statCard}>
            <Ionicons name="brush" size={24} color={Colors.primary} />
            <Text style={styles.statNumber}>{writingLevel2PlusCount}</Text>
            <Text style={styles.statLabel}>Writing L2+</Text>
          </View>
        </View>

        <Text style={styles.sectionHeader}>Words Learned (Last {wordsChartDays} Days)</Text>
        <BarChart
          progress={dailyProgress}
          emptyLabel="Learn some words to see your progress!"
          barColor={Colors.primaryLight}
          barColorActive={Colors.primary}
        />

        <Text style={styles.sectionHeader}>Reading Level 2+ (Last {readingChartDays} Days)</Text>
        <BarChart
          progress={dailyReading}
          emptyLabel="Practice reading hanzi to see your progress!"
          barColor={Colors.primaryLight}
          barColorActive={Colors.primary}
        />

        <Text style={styles.sectionHeader}>Writing Level 2+ (Last {writingChartDays} Days)</Text>
        <BarChart
          progress={dailyWriting}
          emptyLabel="Practice writing hanzi to see your progress!"
          barColor={Colors.primaryLight}
          barColorActive={Colors.primary}
        />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  loading: {
    flex: 1,
    backgroundColor: Colors.background,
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
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    alignItems: 'center',
    gap: 4,
  },
  statNumber: {
    fontSize: 24,
    fontWeight: '700',
    color: Colors.text,
  },
  statLabel: {
    fontSize: 12,
    color: Colors.textSecondary,
    fontWeight: '500',
  },
  sectionHeader: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    paddingTop: 24,
    paddingBottom: 8,
  },
  chartCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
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
    color: Colors.textSecondary,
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
    color: Colors.textSecondary,
  },
  chartArea: {
    flex: 1,
  },
  barsContainer: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 4,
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
    color: Colors.textSecondary,
  },
});

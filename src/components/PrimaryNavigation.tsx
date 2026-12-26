import { Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { colors } from '../ui/theme';

const tabs = ['today', 'goals', 'me'] as const;
export type PrimaryDestination = (typeof tabs)[number];

function TabIcon({ tab }: { tab: PrimaryDestination }) {
  if (tab === 'me') {
    return (
      <View style={styles.profile}>
        <View style={styles.head} />
        <View style={styles.shoulders} />
      </View>
    );
  }
  if (tab === 'goals') {
    return (
      <View style={styles.target}>
        <View style={styles.dot} />
      </View>
    );
  }
  return (
    <View style={styles.sun}>
      <View style={styles.disc} />
      {Array.from({ length: 8 }, (_, i) => (
        <View
          key={i}
          style={[styles.spoke, { transform: [{ rotate: i * 45 + 'deg' }] }]}
        >
          <View style={styles.ray} />
        </View>
      ))}
    </View>
  );
}

export default function PrimaryNavigation({
  active,
  onSelect,
}: {
  active: PrimaryDestination;
  onSelect: (destination: PrimaryDestination) => void;
}) {
  const labels = { today: 'Today', goals: 'Goals', me: 'Me' };
  const insets = useSafeAreaInsets();
  return (
    <View
      style={[
        styles.bar,
        {
          // Some Android gesture bars overlay the window but report zero inset.
          paddingBottom:
            Math.max(insets.bottom, Platform.OS === 'android' ? 26 : 0) + 6,
          paddingLeft: insets.left,
          paddingRight: insets.right,
        },
      ]}
    >
      {tabs.map(destination => (
        <Pressable
          key={destination}
          accessibilityRole="tab"
          accessibilityLabel={labels[destination]}
          accessibilityState={{ selected: active === destination }}
          onPress={() => onSelect(destination)}
          style={({ pressed }) => [styles.item, pressed && { opacity: 0.7 }]}
        >
          <View
            style={[
              styles.marker,
              active === destination && styles.activeMarker,
            ]}
          >
            <TabIcon tab={destination} />
          </View>
          <Text style={[styles.label, active === destination && styles.active]}>
            {labels[destination]}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexShrink: 0,
    flexDirection: 'row',
    backgroundColor: colors.paperRaised,
    borderTopWidth: 1,
    borderTopColor: colors.line,
    paddingBottom: 6,
    paddingTop: 8,
  },
  item: {
    flex: 1,
    alignItems: 'center',
    gap: 4,
    paddingVertical: 4,
    minHeight: 68,
  },
  label: { fontSize: 14, fontWeight: '500', color: colors.ink },
  active: { fontWeight: '600' },
  marker: {
    width: 56,
    height: 30,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeMarker: {
    backgroundColor: colors.greenSoft,
    borderRadius: 16,
    overflow: 'hidden',
  },
  sun: {
    width: 20,
    height: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  disc: {
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 1.4,
    borderColor: colors.ink,
  },
  spoke: { ...StyleSheet.absoluteFillObject, alignItems: 'center' },
  ray: { width: 1.4, height: 3, borderRadius: 1, backgroundColor: colors.ink },
  target: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 1.4,
    borderColor: colors.ink,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 5, height: 5, borderRadius: 3, backgroundColor: colors.ink },
  profile: { alignItems: 'center', gap: 1.5 },
  head: {
    width: 7,
    height: 7,
    borderRadius: 4,
    borderWidth: 1.4,
    borderColor: colors.ink,
  },
  shoulders: {
    width: 15,
    height: 6,
    borderTopLeftRadius: 7,
    borderTopRightRadius: 7,
    borderBottomLeftRadius: 1,
    borderBottomRightRadius: 1,
    borderWidth: 1.4,
    borderColor: colors.ink,
  },
});

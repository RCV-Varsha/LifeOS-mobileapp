import {
  Pressable,
  StyleSheet,
  Text,
  View,
  type ButtonProps,
} from 'react-native';
import { colors, radius } from '../ui/theme';
type Icon = 'close' | 'clear' | 'refresh' | 'menu';
type Props = Omit<ButtonProps, 'color'> & {
  variant?: 'primary' | 'secondary' | 'danger';
  icon?: Icon;
};

function Glyph({ icon }: { icon: Icon }) {
  if (icon === 'menu')
    return (
      <View style={{ gap: 4 }}>
        {[0, 1, 2].map(n => (
          <View key={n} style={styles.line} />
        ))}
      </View>
    );
  if (icon === 'close')
    return (
      <View style={styles.glyph}>
        {['45deg', '-45deg'].map(angle => (
          <View
            key={angle}
            style={[
              styles.line,
              { position: 'absolute', transform: [{ rotate: angle }] },
            ]}
          />
        ))}
      </View>
    );
  if (icon === 'refresh')
    return (
      <View style={styles.glyph}>
        <View style={styles.ring} />
        <View style={styles.arrow} />
      </View>
    );
  return (
    <View style={styles.glyph}>
      <View style={styles.bin} />
      <View style={styles.lid} />
      <View style={styles.handle} />
      {[7, 5, 3].map((width, i) => (
        <View
          key={width}
          style={[
            styles.line,
            { position: 'absolute', left: 15, top: 6 + i * 4, width },
          ]}
        />
      ))}
    </View>
  );
}

export default function ActionButton({
  title,
  onPress,
  disabled,
  accessibilityLabel,
  variant = 'secondary',
  icon,
  ...props
}: Props) {
  if (icon)
    return (
      <Pressable
        {...props}
        accessibilityRole="button"
        accessibilityLabel={accessibilityLabel ?? title}
        accessibilityState={{
          ...props.accessibilityState,
          disabled: Boolean(disabled),
        }}
        disabled={disabled}
        onPress={onPress}
        style={({ pressed }) => [
          styles.hit,
          disabled && { opacity: 0.45 },
          pressed && !disabled && styles.pressed,
        ]}
      >
        <View style={[styles.circle, icon === 'clear' && styles.flat]}>
          <Glyph icon={icon} />
        </View>
      </Pressable>
    );
  return (
    <Pressable
      {...props}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: Boolean(disabled) }}
      style={({ pressed }) => [
        styles.button,
        variant === 'primary' && styles.primary,
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      <Text
        style={[
          styles.label,
          variant === 'primary' && styles.primaryLabel,
          variant === 'danger' && styles.danger,
          disabled && styles.disabledLabel,
        ]}
      >
        {title}
      </Text>
    </Pressable>
  );
}
const styles = StyleSheet.create({
  hit: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  circle: {
    width: 40,
    height: 40,
    borderRadius: 20,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.stone,
    alignItems: 'center',
    justifyContent: 'center',
  },
  flat: { borderWidth: 0, backgroundColor: 'transparent' },
  glyph: {
    width: 22,
    height: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  line: { height: 2, width: 18, borderRadius: 1, backgroundColor: colors.ink },
  ring: {
    width: 17,
    height: 17,
    borderRadius: 9,
    borderWidth: 2,
    borderColor: colors.ink,
    borderRightColor: 'transparent',
    transform: [{ rotate: '7deg' }],
  },
  arrow: {
    position: 'absolute',
    right: 2,
    top: 3,
    width: 7,
    height: 7,
    borderBottomWidth: 2,
    borderRightWidth: 2,
    borderColor: colors.ink,
  },
  bin: {
    position: 'absolute',
    left: 3,
    top: 6,
    width: 10,
    height: 13,
    borderWidth: 1.8,
    borderRadius: 2,
    borderColor: colors.ink,
  },
  lid: {
    position: 'absolute',
    left: 1,
    top: 5,
    height: 2,
    width: 14,
    backgroundColor: colors.ink,
    borderRadius: 1,
  },
  handle: {
    position: 'absolute',
    left: 6,
    top: 3,
    width: 4,
    height: 2,
    backgroundColor: colors.ink,
  },
  button: {
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 13,
    borderRadius: radius.input,
    backgroundColor: colors.stone,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 3,
    flexShrink: 1,
  },
  primary: { backgroundColor: colors.ink },
  label: {
    fontSize: 15,
    lineHeight: 21,
    fontWeight: '600',
    color: colors.ink,
    textAlign: 'center',
  },
  primaryLabel: { color: colors.onInk },
  danger: { color: colors.danger },
  disabled: { backgroundColor: colors.line },
  disabledLabel: { color: '#50595B' },
  pressed: { opacity: 0.75 },
});

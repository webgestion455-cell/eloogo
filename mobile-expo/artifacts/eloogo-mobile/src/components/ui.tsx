import React, { type ReactNode } from 'react';
import {
  ActivityIndicator,
  Image,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
  type ScrollViewProps,
  type TextInputProps,
} from 'react-native';
import { Feather } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useColors } from '@/hooks/useColors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

type AppScreenProps = {
  children: ReactNode;
  header?: ReactNode;
  tabbed?: boolean;
  contentContainerStyle?: ScrollViewProps['contentContainerStyle'];
  refreshControl?: ScrollViewProps['refreshControl'];
};

export function AppScreen({
  children,
  header,
  tabbed = true,
  contentContainerStyle,
  refreshControl,
}: AppScreenProps) {
  const colors = useColors();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const horizontalPadding = width < 360 ? 14 : width >= 768 ? 32 : 20;
  const contentWidth = width >= 768 ? 1040 : undefined;
  return (
    <View style={[styles.fill, { backgroundColor: colors.background }]}>
      {header ? (
        <View
          style={[
            styles.fixedHeader,
            {
              paddingTop:
                Platform.OS === 'web'
                  ? Math.max(67, insets.top + 12)
                  : insets.top + 12,
              paddingHorizontal: horizontalPadding,
              maxWidth: contentWidth,
            },
          ]}
        >
          {header}
        </View>
      ) : null}
      <ScrollView
        keyboardShouldPersistTaps="handled"
        refreshControl={refreshControl}
        contentContainerStyle={[
          styles.screenContent,
          {
            width: '100%',
            alignSelf: 'center',
            maxWidth: contentWidth,
            paddingHorizontal: horizontalPadding,
            paddingTop: header ? 8 : Platform.OS === 'web' ? Math.max(67, insets.top + 12) : insets.top + 12,
            paddingBottom:
              Platform.OS === 'web'
                ? tabbed
                  ? 114
                  : 34
                : tabbed
                  ? insets.bottom + 96
                  : insets.bottom + 24,
          },
          contentContainerStyle,
        ]}
      >
        {children}
      </ScrollView>
    </View>
  );
}

export function BrandHeader({
  rightAction,
}: {
  rightAction?: ReactNode;
}) {
  const colors = useColors();
  return (
    <View style={styles.brandHeader}>
      <View style={styles.brandIdentity}>
        <Image
          source={require('../../assets/images/icon.png')}
          style={styles.brandIcon}
          accessibilityLabel="Logo ElooGo"
        />
        <View>
          <Text style={[styles.brandName, { color: colors.foreground }]}>
            ElooGo
          </Text>
          <Text style={[styles.brandCaption, { color: colors.mutedForeground }]}>
            Espace de gestion
          </Text>
        </View>
      </View>
      {rightAction}
    </View>
  );
}

export function PageHeading({
  title,
  subtitle,
  eyebrow,
}: {
  title: string;
  subtitle?: string;
  eyebrow?: string;
}) {
  const colors = useColors();
  return (
    <View style={styles.heading}>
      {eyebrow ? (
        <Text style={[styles.eyebrow, { color: colors.accentForeground }]}>
          {eyebrow.toUpperCase()}
        </Text>
      ) : null}
      <Text style={[styles.pageTitle, { color: colors.foreground }]}>{title}</Text>
      {subtitle ? (
        <Text style={[styles.pageSubtitle, { color: colors.mutedForeground }]}>
          {subtitle}
        </Text>
      ) : null}
    </View>
  );
}

export function Surface({
  children,
  style,
}: {
  children: ReactNode;
  style?: object;
}) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.surface,
        {
          backgroundColor: colors.card,
          borderColor: colors.border,
          borderRadius: colors.radius,
          shadowColor: colors.foreground,
        },
        style,
      ]}
    >
      {children}
    </View>
  );
}

export function ActionButton({
  label,
  onPress,
  icon,
  variant = 'primary',
  disabled = false,
  testID,
}: {
  label: string;
  onPress: () => void;
  icon?: keyof typeof Feather.glyphMap;
  variant?: 'primary' | 'secondary' | 'quiet';
  disabled?: boolean;
  testID?: string;
}) {
  const colors = useColors();
  const backgroundColor =
    variant === 'primary'
      ? colors.primary
      : variant === 'secondary'
        ? colors.secondary
        : 'transparent';
  const foregroundColor =
    variant === 'primary' ? colors.primaryForeground : colors.foreground;
  return (
    <Pressable
      accessibilityRole="button"
      testID={testID}
      disabled={disabled}
      onPress={() => {
        if (!disabled) {
          void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
          onPress();
        }
      }}
      style={({ pressed }) => [
        styles.button,
        { backgroundColor, borderRadius: Math.min(colors.radius, 16) },
        variant === 'quiet' && { borderWidth: 1, borderColor: colors.border },
        disabled && styles.disabled,
        pressed && !disabled && styles.pressed,
      ]}
    >
      {icon ? (
        <Feather
          name={icon}
          size={17}
          color={variant === 'primary' ? foregroundColor : colors.primary}
        />
      ) : null}
      <Text
        style={[
          styles.buttonText,
          { color: foregroundColor },
          variant !== 'primary' && { color: colors.foreground },
        ]}
      >
        {label}
      </Text>
    </Pressable>
  );
}

export function IconButton({
  icon,
  onPress,
  accessibilityLabel,
  badge,
}: {
  icon: keyof typeof Feather.glyphMap;
  onPress: () => void;
  accessibilityLabel: string;
  badge?: boolean;
}) {
  const colors = useColors();
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      testID={`icon-${accessibilityLabel}`}
      onPress={onPress}
      style={({ pressed }) => [
        styles.iconButton,
        pressed && styles.pressed,
      ]}
    >
      <Feather name={icon} size={20} color={colors.foreground} />
      {badge ? (
      <View
        style={[
          styles.iconBadge,
          { backgroundColor: colors.accent, borderColor: colors.card },
        ]}
      />
      ) : null}
    </Pressable>
  );
}

export function DataField({
  label,
  value,
  ...props
}: TextInputProps & { label: string; value: string }) {
  const colors = useColors();
  return (
    <View style={styles.fieldWrap}>
      <Text style={[styles.fieldLabel, { color: colors.foreground }]}>{label}</Text>
      <TextInput
        {...props}
        value={value}
        placeholderTextColor={colors.mutedForeground}
        style={[
          styles.input,
          {
            color: colors.foreground,
            backgroundColor: colors.card,
            borderColor: colors.border,
          },
          props.style,
        ]}
      />
    </View>
  );
}

export function StatePanel({
  icon,
  title,
  message,
  action,
}: {
  icon: keyof typeof Feather.glyphMap;
  title: string;
  message: string;
  action?: ReactNode;
}) {
  const colors = useColors();
  return (
    <Surface style={styles.statePanel}>
      <View style={[styles.stateIcon, { backgroundColor: colors.accent }]}>
        <Feather name={icon} size={22} color={colors.accentForeground} />
      </View>
      <Text style={[styles.stateTitle, { color: colors.foreground }]}>{title}</Text>
      <Text style={[styles.stateMessage, { color: colors.mutedForeground }]}>
        {message}
      </Text>
      {action ? <View style={styles.stateAction}>{action}</View> : null}
    </Surface>
  );
}

export function LoadingPanel({ label = 'Chargement...' }: { label?: string }) {
  const colors = useColors();
  return (
    <View style={styles.loading}>
      <ActivityIndicator color={colors.accentForeground} />
      <Text style={[styles.loadingText, { color: colors.mutedForeground }]}>
        {label}
      </Text>
    </View>
  );
}

export function StatusPill({ label, positive = false }: { label: string; positive?: boolean }) {
  const colors = useColors();
  return (
    <View
      style={[
        styles.statusPill,
        {
          backgroundColor: positive ? colors.successSoft : colors.secondary,
        },
      ]}
    >
      <View
        style={[
          styles.statusDot,
          { backgroundColor: positive ? colors.success : colors.mutedForeground },
        ]}
      />
      <Text
        style={[
          styles.statusText,
          { color: positive ? colors.success : colors.mutedForeground },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  screenContent: { gap: 18 },
  fixedHeader: { alignSelf: 'center', width: '100%', paddingBottom: 6 },
  brandHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 48,
  },
  brandIdentity: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  brandIcon: { width: 38, height: 38, borderRadius: 12 },
  brandName: { fontFamily: 'Inter_700Bold', fontSize: 16, letterSpacing: -0.3 },
  brandCaption: { fontFamily: 'Inter_400Regular', fontSize: 11, marginTop: 1 },
  heading: { gap: 7 },
  eyebrow: { fontFamily: 'Inter_700Bold', fontSize: 10, letterSpacing: 1.35 },
  pageTitle: { fontFamily: 'Inter_700Bold', fontSize: 27, letterSpacing: -0.8 },
  pageSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 14, lineHeight: 21 },
  surface: {
    borderWidth: 1,
    padding: 17,
    shadowOpacity: 0.035,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 5 },
    elevation: 1,
  },
  button: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 16,
  },
  buttonText: { fontFamily: 'Inter_600SemiBold', fontSize: 14 },
  disabled: { opacity: 0.55 },
  pressed: { opacity: 0.76, transform: [{ scale: 0.985 }] },
  iconButton: {
    alignItems: 'center',
    height: 42,
    justifyContent: 'center',
    position: 'relative',
    width: 42,
  },
  iconBadge: {
    borderRadius: 5,
    borderWidth: 2,
    height: 10,
    position: 'absolute',
    right: 7,
    top: 7,
    width: 10,
  },
  fieldWrap: { gap: 8 },
  fieldLabel: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  input: {
    borderRadius: 15,
    borderWidth: 1,
    fontFamily: 'Inter_400Regular',
    fontSize: 15,
    minHeight: 54,
    paddingHorizontal: 15,
  },
  statePanel: { alignItems: 'center', paddingHorizontal: 20, paddingVertical: 25 },
  stateIcon: {
    alignItems: 'center',
    borderRadius: 18,
    height: 52,
    justifyContent: 'center',
    marginBottom: 15,
    width: 52,
  },
  stateTitle: {
    fontFamily: 'Inter_700Bold',
    fontSize: 16,
    marginBottom: 7,
    textAlign: 'center',
  },
  stateMessage: {
    fontFamily: 'Inter_400Regular',
    fontSize: 13,
    lineHeight: 19,
    textAlign: 'center',
  },
  stateAction: { marginTop: 16, width: '100%' },
  loading: { alignItems: 'center', gap: 11, paddingVertical: 32 },
  loadingText: { fontFamily: 'Inter_500Medium', fontSize: 13 },
  statusPill: {
    alignItems: 'center',
    borderRadius: 100,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  statusDot: { borderRadius: 4, height: 7, width: 7 },
  statusText: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
});

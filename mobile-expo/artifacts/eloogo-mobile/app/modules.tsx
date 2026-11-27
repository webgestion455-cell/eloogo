import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { ActionButton, AppScreen, PageHeading, Surface, StatePanel } from '@/src/components/ui';
import { kindsFor } from '@/src/lib/kinds';
import { hasPermission, moduleLabel } from '@/src/lib/data';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

const MODULE_ORDER = ['school', 'clinic', 'hotel', 'construction', 'commerce', 'fashion', 'restaurant', 'crm', 'cms'];
const MODULE_ICONS: Record<string, keyof typeof Feather.glyphMap> = {
  school: 'book-open', clinic: 'activity', hotel: 'home', construction: 'hard-hat',
  commerce: 'shopping-bag', fashion: 'scissors', restaurant: 'coffee', crm: 'users', cms: 'globe',
};

export default function ModulesScreen() {
  const colors = useColors();
  const router = useRouter();
  const { activeWorkspace } = useWorkspace();
  if (!activeWorkspace) {
    return <AppScreen><StatePanel icon="briefcase" title="Aucun espace actif" message="Sélectionnez un espace pour accéder à ses modules." /></AppScreen>;
  }
  const kinds = kindsFor(activeWorkspace.sector, activeWorkspace.enabledModules)
    .filter((kind) => hasPermission(activeWorkspace, `rec.${kind.id}`));
  const groups = MODULE_ORDER.map((module) => ({
    module,
    items: kinds.filter((kind) => kind.module === module),
  })).filter((group) => group.items.length > 0);
  return (
    <AppScreen>
      <PageHeading eyebrow={activeWorkspace.name} title="Modules métier" subtitle="Accédez aux outils de gestion activés pour votre espace et autorisés par votre rôle." />
      {activeWorkspace.sector === 'restaurant' ? <ActionButton label="Gestion du restaurant" icon="coffee" onPress={() => router.push('/restaurant' as any)} /> : null}
      {groups.length === 0 ? (
        <StatePanel icon="grid" title="Aucun module accessible" message="Les modules disponibles dépendent des options activées et des autorisations de votre espace." />
      ) : groups.map((group) => (
        <View key={group.module} style={styles.group}>
          <View style={styles.groupHeading}>
            <View style={[styles.groupIcon, { backgroundColor: colors.secondary }]}>
              <Feather name={MODULE_ICONS[group.module] ?? 'grid'} size={17} color={colors.foreground} />
            </View>
            <Text style={[styles.groupTitle, { color: colors.foreground }]}>{moduleLabel(group.module)}</Text>
            <Text style={[styles.groupCount, { color: colors.mutedForeground }]}>{group.items.length}</Text>
          </View>
          <Surface style={styles.card}>
            {group.items.map((kind, index) => (
              <React.Fragment key={kind.id}>
                {index > 0 ? <View style={[styles.separator, { backgroundColor: colors.border }]} /> : null}
                <Pressable
                  accessibilityRole="button"
                  testID={`module-${kind.id}`}
                  onPress={() => router.push(`/module/${kind.id}` as any)}
                  style={({ pressed }) => [styles.item, pressed && styles.pressed]}
                >
                  <View style={[styles.itemIcon, { backgroundColor: colors.secondary }]}>
                    <Feather name="folder" size={16} color={colors.foreground} />
                  </View>
                  <View style={styles.itemCopy}>
                    <Text style={[styles.itemTitle, { color: colors.foreground }]}>{kind.label}</Text>
                    <Text style={[styles.itemSubtitle, { color: colors.mutedForeground }]}>{kind.singular}</Text>
                  </View>
                  <Feather name="chevron-right" size={17} color={colors.mutedForeground} />
                </Pressable>
              </React.Fragment>
            ))}
          </Surface>
        </View>
      ))}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  group: { gap: 9 },
  groupHeading: { alignItems: 'center', flexDirection: 'row', gap: 9 },
  groupIcon: { alignItems: 'center', borderRadius: 11, height: 34, justifyContent: 'center', width: 34 },
  groupTitle: { flex: 1, fontFamily: 'Inter_700Bold', fontSize: 14, textTransform: 'capitalize' },
  groupCount: { fontFamily: 'Inter_600SemiBold', fontSize: 11 },
  card: { paddingHorizontal: 12, paddingVertical: 2 },
  item: { alignItems: 'center', flexDirection: 'row', gap: 11, minHeight: 61, paddingVertical: 9 },
  itemIcon: { alignItems: 'center', borderRadius: 11, height: 36, justifyContent: 'center', width: 36 },
  itemCopy: { flex: 1, gap: 3 },
  itemTitle: { fontFamily: 'Inter_600SemiBold', fontSize: 13 },
  itemSubtitle: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  separator: { height: StyleSheet.hairlineWidth, marginLeft: 47 },
  pressed: { opacity: 0.72 },
});

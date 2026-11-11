import React, { useMemo, useState } from 'react';
import { Alert, Pressable, StyleSheet, Switch, Text, TextInput, View } from 'react-native';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppScreen, ActionButton, LoadingPanel, StatePanel, StatusPill, Surface } from '@/src/components/ui';
import { getKind } from '@/src/lib/kinds';
import type { Field, Kind } from '@/src/lib/kinds';
import { formatDate, hasPermission, moduleLabel, statusLabel } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

type RecordRow = {
  id: string; tenant_id: string; kind: string; title: string; status: string | null;
  amount: number | null; starts_at: string | null; is_public: boolean;
  data: Record<string, string>; created_at: string; updated_at?: string;
};
type Draft = { id?: string; values: Record<string, string>; is_public: boolean };
const CORE_FIELDS = new Set(['title', 'status', 'amount', 'starts_at']);
const SCHOOL_ID_REF_KINDS = new Set(['student', 'class', 'tuition_charge']);

function fieldValue(draft: Draft, field: Field) {
  return draft.values[field.key] ?? '';
}

function toDateTimeInput(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  const pad = (part: number) => String(part).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

function parseDateTimeInput(value: string): string | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})$/.exec(value.trim());
  if (!match) throw new Error('Saisissez une date et une heure au format AAAA-MM-JJ HH:MM.');
  const [, yearText, monthText, dayText, hourText, minuteText] = match;
  const year = Number(yearText), month = Number(monthText), day = Number(dayText);
  const hour = Number(hourText), minute = Number(minuteText);
  const date = new Date(year, month - 1, day, hour, minute, 0, 0);
  if (date.getFullYear() !== year || date.getMonth() !== month - 1 || date.getDate() !== day ||
      date.getHours() !== hour || date.getMinutes() !== minute) {
    throw new Error('La date ou l’heure saisie n’existe pas.');
  }
  return date.toISOString();
}

function isValidDateInput(value: string) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]), month = Number(match[2]), day = Number(match[3]);
  const date = new Date(year, month - 1, day);
  return date.getFullYear() === year && date.getMonth() === month - 1 && date.getDate() === day;
}

function initialDraft(kind: Kind, record?: RecordRow) {
  const values: Record<string, string> = {};
  for (const field of kind.fields) {
    let value = '';
    if (record) {
      value = CORE_FIELDS.has(field.key)
        ? String((record as unknown as Record<string, unknown>)[field.key] ?? '')
        : String(record.data?.[field.key] ?? '');
      if (field.key === 'starts_at' && value) value = toDateTimeInput(value);
      if (field.key === 'portal_code' && /^\$2[aby]\$/.test(value)) value = '';
    } else if (field.key === 'status') {
      value = field.options?.[0] ?? '';
    }
    values[field.key] = value;
  }
  return { id: record?.id, values, is_public: record?.is_public ?? false };
}

function getReferenceOptions(tenantId: string, parentKind: string, field: Field) {
  return async () => {
    const client = requireSupabase();
    if (SCHOOL_ID_REF_KINDS.has(field.ref ?? '')) {
      const { data, error } = await client.rpc('get_school_reference_options', {
        p_tenant: tenantId, p_parent_kind: parentKind, p_reference_kind: field.ref!,
      });
      if (error) throw error;
      return (data ?? []).map((row: any) => ({ id: String(row.id), label: String(row.label ?? row.title ?? row.id) }));
    }
    const { data, error } = await client.from('records').select('id,title')
      .eq('tenant_id', tenantId).eq('kind', field.ref!).order('title').limit(500);
    if (error) throw error;
    return (data ?? []).map((row: any) => ({ id: String(row.id), label: String(row.title ?? row.id) }));
  };
}

function FieldControl({ field, value, onChange, tenantId, kindId }: {
  field: Field; value: string; onChange: (value: string) => void; tenantId: string; kindId: string;
}) {
  const colors = useColors();
  const refs = useQuery({
    queryKey: ['mobile-record-ref', tenantId, kindId, field.key, field.ref],
    queryFn: getReferenceOptions(tenantId, kindId, field),
    enabled: field.type === 'ref' && Boolean(field.ref),
    staleTime: 30_000,
  });
  const common = {
    value,
    onChangeText: onChange,
    placeholder: field.hint ?? field.label,
    placeholderTextColor: colors.mutedForeground,
    style: [styles.input, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border }],
    autoCapitalize: field.type === 'email' ? 'none' as const : 'sentences' as const,
    keyboardType: (field.type === 'email' ? 'email-address' : field.type === 'phone' ? 'phone-pad' : field.type === 'number' || field.type === 'money' ? 'decimal-pad' : 'default') as any,
    secureTextEntry: field.type === 'password',
  };
  if (field.type === 'select') {
    return (
      <View style={styles.options}>
        {(field.options ?? []).map((option) => (
          <Pressable key={option} onPress={() => onChange(option)}
            style={[styles.option, { borderColor: value === option ? colors.accentForeground : colors.border, backgroundColor: value === option ? colors.accent : colors.card }]}>
            <Text style={{ color: value === option ? colors.accentForeground : colors.foreground, fontFamily: 'Inter_500Medium', fontSize: 12 }}>{option}</Text>
          </Pressable>
        ))}
      </View>
    );
  }
  if (field.type === 'ref') {
    return (
      <View style={styles.options}>
        {refs.isLoading ? <Text style={{ color: colors.mutedForeground }}>Chargement des références…</Text> : null}
        {(refs.data ?? []).map((option) => (
          <Pressable key={option.id} onPress={() => onChange(option.id)}
            style={[styles.option, { borderColor: value === option.id ? colors.accentForeground : colors.border, backgroundColor: value === option.id ? colors.accent : colors.card }]}>
            <Text style={{ color: value === option.id ? colors.accentForeground : colors.foreground, fontFamily: 'Inter_500Medium', fontSize: 12 }}>{option.label}</Text>
          </Pressable>
        ))}
        {!refs.isLoading && (refs.data ?? []).length === 0 ? <Text style={{ color: colors.mutedForeground, fontSize: 12 }}>Aucune référence disponible. Créez d’abord l’élément lié.</Text> : null}
      </View>
    );
  }
  if (field.type === 'textarea') {
    return <TextInput {...common} multiline textAlignVertical="top" maxLength={5000} style={[common.style, styles.multiline]} />;
  }
  if (field.type === 'date') {
    return <TextInput {...common} placeholder="AAAA-MM-JJ" />;
  }
  if (field.type === 'datetime') {
    return <TextInput {...common} placeholder="AAAA-MM-JJ HH:MM" />;
  }
  if (field.type === 'image') {
    return <TextInput {...common} placeholder="Lien de l’image" autoCapitalize="none" />;
  }
  return <TextInput {...common} maxLength={field.type === 'password' ? 40 : 300} />;
}

export default function ModuleRecordsScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { kind: kindParam } = useLocalSearchParams<{ kind: string }>();
  const { activeWorkspace } = useWorkspace();
  const kind = getKind(String(kindParam ?? ''));
  const [search, setSearch] = useState('');
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saving, setSaving] = useState(false);
  const allowed = Boolean(activeWorkspace && kind && hasPermission(activeWorkspace, `rec.${kind.id}`));
  const query = useQuery({
    queryKey: ['mobile-kind-records', activeWorkspace?.id, kind?.id],
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('records').select('*')
        .eq('tenant_id', activeWorkspace!.id).eq('kind', kind!.id)
        .order('created_at', { ascending: false }).limit(500);
      if (error) throw error;
      return (data ?? []) as RecordRow[];
    },
    enabled: allowed,
    staleTime: 15_000,
  });
  const rows = useMemo(() => (query.data ?? []).filter((row) =>
    JSON.stringify([row.title, row.data, row.status]).toLowerCase().includes(search.toLowerCase())
  ), [query.data, search]);

  if (!activeWorkspace) return <AppScreen><StatePanel icon="briefcase" title="Aucun espace actif" message="Sélectionnez un espace pour continuer." action={<ActionButton label="Voir mes espaces" icon="grid" onPress={() => router.push('/(tabs)/spaces')} />} /></AppScreen>;
  if (!kind || !allowed) return <AppScreen><StatePanel icon="lock" title="Module indisponible" message="Ce module n’existe pas dans cet espace ou votre rôle ne permet pas d’y accéder." action={<ActionButton label="Retour aux modules" icon="arrow-left" onPress={() => router.replace('/modules' as any)} />} /></AppScreen>;

  const openNew = () => setDraft(initialDraft(kind));
  const openEdit = (record: RecordRow) => setDraft(initialDraft(kind, record));
  const updateField = (field: Field, value: string) => setDraft((current) => current ? ({
    ...current, values: { ...current.values, [field.key]: value },
  }) : current);

  const save = async () => {
    if (!draft || saving) return;
    for (const field of kind.fields) {
      const value = fieldValue(draft, field).trim();
      if (field.required && !value) {
        Alert.alert('Champ obligatoire', `Veuillez renseigner « ${field.label} ».`);
        return;
      }
      if (field.type === 'email' && value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) {
        Alert.alert('Adresse e-mail invalide', `Vérifiez le champ « ${field.label} ».`);
        return;
      }
      if ((field.type === 'number' || field.type === 'money') && value) {
        const n = Number(value.replace(',', '.'));
        if (!Number.isFinite(n) || (field.min != null && n < field.min) || (field.max != null && n > field.max)) {
          Alert.alert('Valeur invalide', `Vérifiez le champ « ${field.label} ».`);
          return;
        }
      }
      if (field.type === 'password' && value && (value.length < 6 || value.length > 40)) {
        Alert.alert('Code invalide', 'Le code d’accès doit contenir entre 6 et 40 caractères.');
        return;
      }
    }
    const data: Record<string, string> = {};
    for (const field of kind.fields) {
      if (!CORE_FIELDS.has(field.key)) data[field.key] = draft.values[field.key] ?? '';
    }
    if (kind.id === 'student' && !data.portal_code && draft.id) {
      const original = query.data?.find((row) => row.id === draft.id)?.data?.portal_code;
      if (original && /^\$2[aby]\$/.test(original)) data.portal_code = original;
    }
    if (kind.id === 'student' && !draft.id && !data.portal_code?.trim()) {
      Alert.alert('Code d’accès requis', 'Définissez un code confidentiel pour le portail parent / élève.');
      return;
    }
    const title = draft.values.title?.trim();
    if (!title) {
      Alert.alert('Champ obligatoire', 'Veuillez renseigner le champ principal.');
      return;
    }
    const amountText = draft.values.amount;
    const startsAtText = draft.values.starts_at;
    const payload = {
      tenant_id: activeWorkspace.id,
      kind: kind.id,
      title: title.slice(0, 200),
      status: draft.values.status || null,
      amount: amountText ? Number(amountText) : null,
      starts_at: startsAtText ? (new Date(startsAtText).toISOString()) : null,
      is_public: Boolean(kind.publicable && draft.is_public),
      data,
    };
    setSaving(true);
    try {
      const client = requireSupabase();
      let error: { message: string } | null = null;
      if (draft.id) {
        const result = await client.from('records').update(payload)
          .eq('tenant_id', activeWorkspace.id).eq('id', draft.id);
        error = result.error;
      } else {
        const result = await client.from('records').insert(payload);
        error = result.error;
      }
      if (error) throw error;
      setDraft(null);
      await queryClient.invalidateQueries({ queryKey: ['mobile-kind-records', activeWorkspace.id, kind.id] });
      await queryClient.invalidateQueries({ queryKey: ['records', activeWorkspace.id] });
      await queryClient.invalidateQueries({ queryKey: ['record', activeWorkspace.id] });
      Alert.alert('Enregistré', `${kind.singular} enregistré avec succès.`);
    } catch (error) {
      const message = String((error as any)?.message ?? 'Une erreur est survenue.');
      const friendly = message.includes('records_school_matricule_unique')
        ? 'Ce matricule est déjà attribué dans cet établissement.'
        : message.includes('hotel_booking_overlap')
          ? 'Cette chambre est déjà réservée sur cette période.'
          : message.includes('clinic_appointment_overlap')
            ? 'Ce praticien a déjà un rendez-vous sur ce créneau.'
            : message.includes('insufficient_stock')
              ? 'Le stock disponible est insuffisant.'
              : 'Enregistrement impossible. Vérifiez les informations et réessayez.';
      Alert.alert('Enregistrement impossible', friendly);
    } finally {
      setSaving(false);
    }
  };

  const remove = (record: RecordRow) => Alert.alert('Supprimer cet élément ?', `« ${record.title} » sera supprimé de cet espace.`, [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Supprimer', style: 'destructive', onPress: async () => {
      const { error } = await requireSupabase().from('records').delete()
        .eq('tenant_id', activeWorkspace.id).eq('id', record.id);
      if (error) Alert.alert('Suppression impossible', 'Cet élément n’a pas pu être supprimé.');
      else {
        await queryClient.invalidateQueries({ queryKey: ['mobile-kind-records', activeWorkspace.id, kind.id] });
        await queryClient.invalidateQueries({ queryKey: ['records', activeWorkspace.id] });
      }
    }},
  ]);

  return (
    <AppScreen>
      <View style={styles.topLine}>
        <Pressable accessibilityRole="button" accessibilityLabel="Retour aux modules" onPress={() => router.replace('/modules' as any)} style={styles.back}>
          <Feather name="arrow-left" size={21} color={colors.foreground} />
        </Pressable>
        <View style={{ flex: 1 }}>
          <Text style={[styles.topEyebrow, { color: colors.mutedForeground }]}>{moduleLabel(kind.module)}</Text>
          <Text style={[styles.topTitle, { color: colors.foreground }]}>{kind.label}</Text>
        </View>
        <Text style={[styles.total, { color: colors.mutedForeground }]}>{rows.length}</Text>
      </View>
      <TextInput value={search} onChangeText={setSearch} placeholder="Rechercher…" placeholderTextColor={colors.mutedForeground}
        style={[styles.search, { color: colors.foreground, backgroundColor: colors.card, borderColor: colors.border }]} />
      <ActionButton label={`Ajouter ${kind.singular}`} icon="plus" onPress={openNew} />
      {query.isLoading ? <LoadingPanel label="Chargement des données…" /> : query.error ? (
        <StatePanel icon="wifi-off" title="Données indisponibles" message="Impossible de charger ce module. Actualisez et réessayez." action={<ActionButton label="Réessayer" icon="refresh-cw" onPress={() => void query.refetch()} />} />
      ) : rows.length === 0 ? (
        <StatePanel icon="inbox" title={`Aucun ${kind.singular}`} message="Les éléments de ce module apparaîtront ici après leur création." action={<ActionButton label="Ajouter" icon="plus" onPress={openNew} />} />
      ) : rows.map((record) => (
        <Surface key={record.id} style={styles.recordCard}>
          <Pressable onPress={() => openEdit(record)} style={styles.recordMain}>
            <Text numberOfLines={2} style={[styles.recordTitle, { color: colors.foreground }]}>{record.title}</Text>
            <Text style={[styles.recordMeta, { color: colors.mutedForeground }]}>{formatDate(record.starts_at ?? record.created_at)}</Text>
            {record.status ? <StatusPill label={statusLabel(record.status)} positive={['active', 'paid', 'completed', 'livrée', 'publié'].includes(record.status.toLowerCase())} /> : null}
            {record.amount != null ? <Text style={[styles.amount, { color: colors.foreground }]}>{new Intl.NumberFormat('fr-FR').format(record.amount)} {activeWorkspace.currency}</Text> : null}
          </Pressable>
          <View style={styles.actions}>
            <Pressable accessibilityRole="button" accessibilityLabel="Modifier" onPress={() => openEdit(record)} style={styles.actionIcon}><Feather name="edit-2" size={17} color={colors.foreground} /></Pressable>
            <Pressable accessibilityRole="button" accessibilityLabel="Supprimer" onPress={() => remove(record)} style={styles.actionIcon}><Feather name="trash-2" size={17} color={'#dc2626'} /></Pressable>
          </View>
        </Surface>
      ))}
      {draft ? (
        <View style={[styles.editor, { backgroundColor: colors.card, borderColor: colors.border }]}>
          <View style={styles.editorHeading}>
            <Text style={[styles.editorTitle, { color: colors.foreground }]}>{draft.id ? 'Modifier' : 'Nouveau'} {kind.singular}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Fermer" onPress={() => setDraft(null)}><Feather name="x" size={22} color={colors.foreground} /></Pressable>
          </View>
          {kind.fields.map((field) => (
            <View key={field.key} style={styles.field}>
              <Text style={[styles.label, { color: colors.foreground }]}>{field.label}{field.required ? ' *' : ''}</Text>
              <FieldControl field={field} value={fieldValue(draft, field)} onChange={(value) => updateField(field, value)} tenantId={activeWorkspace.id} kindId={kind.id} />
              {field.hint && field.type !== 'select' && field.type !== 'ref' ? <Text style={[styles.hint, { color: colors.mutedForeground }]}>{field.hint}</Text> : null}
            </View>
          ))}
          {kind.publicable ? (
            <View style={styles.publicToggle}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.label, { color: colors.foreground }]}>Visible sur le site public</Text>
                <Text style={[styles.hint, { color: colors.mutedForeground }]}>Publier cet élément sur le site de votre établissement.</Text>
              </View>
              <Switch value={draft.is_public} onValueChange={(value) => setDraft((current) => current ? { ...current, is_public: value } : current)} />
            </View>
          ) : null}
          <ActionButton label={saving ? 'Enregistrement…' : 'Enregistrer'} icon="check" disabled={saving} onPress={() => void save()} />
          <ActionButton label="Annuler" variant="quiet" onPress={() => setDraft(null)} />
        </View>
      ) : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  topLine: { alignItems: 'center', flexDirection: 'row', gap: 10 },
  back: { alignItems: 'center', height: 42, justifyContent: 'center', width: 36 },
  topEyebrow: { fontFamily: 'Inter_600SemiBold', fontSize: 10, textTransform: 'uppercase', letterSpacing: 1 },
  topTitle: { fontFamily: 'Inter_700Bold', fontSize: 20 },
  total: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  search: { borderWidth: 1, borderRadius: 14, minHeight: 48, paddingHorizontal: 14, fontFamily: 'Inter_400Regular', fontSize: 14 },
  recordCard: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 13 },
  recordMain: { flex: 1, gap: 6 },
  recordTitle: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  recordMeta: { fontFamily: 'Inter_400Regular', fontSize: 11 },
  amount: { fontFamily: 'Inter_700Bold', fontSize: 13 },
  actions: { flexDirection: 'row', gap: 2 },
  actionIcon: { alignItems: 'center', justifyContent: 'center', width: 38, height: 42 },
  editor: { borderWidth: 1, borderRadius: 18, padding: 15, gap: 14, marginTop: 6 },
  editorHeading: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  editorTitle: { fontFamily: 'Inter_700Bold', fontSize: 17, textTransform: 'capitalize' },
  field: { gap: 7 },
  label: { fontFamily: 'Inter_600SemiBold', fontSize: 12 },
  hint: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  input: { borderWidth: 1, borderRadius: 13, minHeight: 48, paddingHorizontal: 13, paddingVertical: 10, fontFamily: 'Inter_400Regular', fontSize: 14 },
  multiline: { minHeight: 100 },
  options: { flexDirection: 'row', flexWrap: 'wrap', gap: 7 },
  option: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 11, paddingVertical: 9 },
  publicToggle: { alignItems: 'center', flexDirection: 'row', gap: 12 },
});

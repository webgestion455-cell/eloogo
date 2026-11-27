import React, { useState } from 'react';
import { Alert, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppScreen, ActionButton, LoadingPanel, PageHeading, StatePanel, Surface } from '@/src/components/ui';
import { hasPermission } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function RestaurantCashScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const tenantId = activeWorkspace?.id;
  const allowed = Boolean(activeWorkspace && activeWorkspace.sector === 'restaurant' && hasPermission(activeWorkspace, 'cash.manage'));
  const [opening, setOpening] = useState('');
  const [closing, setClosing] = useState('');
  const [amount, setAmount] = useState('');
  const [description, setDescription] = useState('');
  const [notes, setNotes] = useState('');
  const query = useQuery({
    queryKey: ['mobile-restaurant-cash', tenantId],
    enabled: Boolean(tenantId && allowed),
    queryFn: async () => {
      const db = requireSupabase();
      const { data: shifts, error } = await db.from('restaurant_cash_shifts').select('id,opening_cash,closing_cash,expected_cash,difference,status,opened_at,closed_at,notes').eq('tenant_id', tenantId!).order('opened_at', { ascending: false }).limit(10);
      if (error) throw error;
      const active = (shifts ?? []).find(s => s.status === 'open') ?? null;
      const { data: movements, error: movementError } = await db.from('restaurant_cash_movements').select('id,shift_id,kind,method,amount,description,created_at').eq('tenant_id', tenantId!).order('created_at', { ascending: false }).limit(50);
      if (movementError) throw movementError;
      return { shifts: shifts ?? [], active, movements: movements ?? [] };
    },
    staleTime: 10000,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['mobile-restaurant-cash', tenantId] });
  const openShift = async () => {
    const value = Number(opening.replace(',', '.'));
    if (!Number.isFinite(value) || value < 0 || !tenantId || !user) return Alert.alert('Montant invalide', 'Saisissez un fonds de caisse initial égal ou supérieur à zéro.');
    const { error } = await requireSupabase().from('restaurant_cash_shifts').insert({ tenant_id: tenantId, opened_by: user.id, opening_cash: value, status: 'open' });
    if (error) Alert.alert('Ouverture impossible', error.message.includes('duplicate') ? 'Une caisse est déjà ouverte.' : error.message);
    else { setOpening(''); refresh(); }
  };
  const addMovement = async (kind: 'cash_in'|'cash_out') => {
    const value = Number(amount.replace(',', '.'));
    if (!query.data?.active || !Number.isFinite(value) || value <= 0 || !description.trim() || !tenantId || !user) {
      Alert.alert('Mouvement incomplet', 'Indiquez un montant supérieur à zéro et un motif.');
      return;
    }
    const { error } = await requireSupabase().from('restaurant_cash_movements').insert({ tenant_id: tenantId, shift_id: query.data.active.id, kind, method: 'cash', amount: value, description: description.trim(), created_by: user.id });
    if (error) Alert.alert('Mouvement refusé', error.message);
    else { setAmount(''); setDescription(''); refresh(); }
  };
  const closeShift = async () => {
    const value = Number(closing.replace(',', '.'));
    if (!query.data?.active || !Number.isFinite(value) || value < 0) return Alert.alert('Comptage invalide', 'Saisissez le montant réellement compté.');
    const { data, error } = await requireSupabase().rpc('close_restaurant_cash_shift', { p_shift_id: query.data.active.id, p_closing_cash: value, p_notes: notes.trim() });
    if (error) Alert.alert('Clôture impossible', error.message);
    else {
      const result = data as unknown as { expected_cash?: number; difference?: number } | null;
      Alert.alert('Caisse clôturée', 'Solde théorique : '+Number(result?.expected_cash ?? 0).toLocaleString('fr-FR')+' · Écart : '+Number(result?.difference ?? 0).toLocaleString('fr-FR'));
      setClosing(''); setNotes(''); refresh();
    }
  };
  if (!allowed) return <AppScreen><StatePanel icon="lock" title="Accès non autorisé" message="La gestion de caisse nécessite l’autorisation cash.manage." /></AppScreen>;
  return <AppScreen refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void refresh()} tintColor={colors.accentForeground} />}>
    <PageHeading eyebrow={activeWorkspace?.name ?? 'Restaurant'} title="Caisse & clôture" subtitle="Suivez les encaissements, les entrées et sorties manuelles, puis rapprochez le montant réellement compté." />
    {query.isLoading ? <LoadingPanel label="Chargement de la caisse…" /> : null}
    {query.error ? <StatePanel icon="wifi-off" title="Caisse indisponible" message="Réessayez après avoir vérifié votre connexion." action={<ActionButton label="Réessayer" icon="refresh-cw" onPress={() => void refresh()} />} /> : null}
    {query.data?.active ? <Surface style={styles.card}>
      <Text style={[styles.heading,{color:colors.foreground}]}>Session ouverte</Text>
      <Text style={[styles.meta,{color:colors.mutedForeground}]}>Ouverte le {new Date(query.data.active.opened_at).toLocaleString('fr-FR')}</Text>
      <Text style={[styles.amount,{color:colors.foreground}]}>Fonds initial : {Number(query.data.active.opening_cash).toLocaleString('fr-FR')} {activeWorkspace?.currency}</Text>
      <Text style={[styles.heading,{color:colors.foreground}]}>Mouvement manuel en espèces</Text>
      <TextInput value={amount} onChangeText={setAmount} keyboardType="decimal-pad" placeholder="Montant" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <TextInput value={description} onChangeText={setDescription} placeholder="Motif du mouvement" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <View style={styles.actions}><ActionButton label="Entrée de caisse" icon="plus" onPress={() => void addMovement('cash_in')} /><ActionButton label="Sortie de caisse" variant="quiet" icon="minus" onPress={() => void addMovement('cash_out')} /></View>
      <Text style={[styles.heading,{color:colors.foreground}]}>Clôturer la caisse</Text>
      <TextInput value={closing} onChangeText={setClosing} keyboardType="decimal-pad" placeholder="Espèces réellement comptées" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <TextInput value={notes} onChangeText={setNotes} placeholder="Notes de clôture (facultatif)" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <ActionButton label="Calculer l’écart et clôturer" icon="check-circle" onPress={() => void closeShift()} disabled={!closing.trim()} />
    </Surface> : <Surface style={styles.card}>
      <Text style={[styles.heading,{color:colors.foreground}]}>Aucune caisse ouverte</Text>
      <Text style={[styles.meta,{color:colors.mutedForeground}]}>Ouvrez une session avant d’enregistrer les encaissements au comptoir.</Text>
      <TextInput value={opening} onChangeText={setOpening} keyboardType="decimal-pad" placeholder="Fonds de caisse initial" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <ActionButton label="Ouvrir la caisse" icon="unlock" onPress={() => void openShift()} disabled={!opening.trim()} />
    </Surface>}
    <View style={styles.section}><Text style={[styles.heading,{color:colors.foreground}]}>Historique récent</Text>
      {(query.data?.movements ?? []).map(m => <Surface key={m.id} style={styles.history}><Text style={[styles.rowTitle,{color:colors.foreground}]}>{m.description}</Text><Text style={[styles.meta,{color:colors.mutedForeground}]}>{m.kind === 'sale' ? 'Vente' : m.kind === 'cash_in' ? 'Entrée' : m.kind === 'cash_out' ? 'Sortie' : 'Remboursement'} · {m.method} · {new Date(m.created_at).toLocaleString('fr-FR')}</Text><Text style={[styles.amount,{color:colors.foreground}]}>{Number(m.amount).toLocaleString('fr-FR')} {activeWorkspace?.currency}</Text></Surface>)}
    </View>
    <View style={styles.section}><Text style={[styles.heading,{color:colors.foreground}]}>Sessions précédentes</Text>
      {(query.data?.shifts ?? []).filter(s => s.status === 'closed').map(s => <Surface key={s.id} style={styles.history}><Text style={[styles.rowTitle,{color:colors.foreground}]}>Clôture du {new Date(s.closed_at ?? s.opened_at).toLocaleString('fr-FR')}</Text><Text style={[styles.meta,{color:colors.mutedForeground}]}>Attendu : {Number(s.expected_cash ?? 0).toLocaleString('fr-FR')} · Compté : {Number(s.closing_cash ?? 0).toLocaleString('fr-FR')}</Text><Text style={[styles.amount,{color:Number(s.difference)===0?colors.success:colors.destructive}]}>Écart : {Number(s.difference ?? 0).toLocaleString('fr-FR')} {activeWorkspace?.currency}</Text></Surface>)}
    </View>
  </AppScreen>;
}
const styles=StyleSheet.create({card:{gap:11,padding:15},section:{gap:9},heading:{fontFamily:'Inter_700Bold',fontSize:15},meta:{fontFamily:'Inter_400Regular',fontSize:11,lineHeight:16},amount:{fontFamily:'Inter_700Bold',fontSize:14},input:{borderWidth:1,borderRadius:10,paddingHorizontal:11,paddingVertical:10,fontFamily:'Inter_400Regular',fontSize:13},actions:{flexDirection:'row',flexWrap:'wrap',gap:8},history:{gap:4,padding:12},rowTitle:{fontFamily:'Inter_600SemiBold',fontSize:13}});

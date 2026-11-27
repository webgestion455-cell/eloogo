import React, { useMemo, useState } from 'react';
import { Alert, Pressable, RefreshControl, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'expo-router';
import { Feather } from '@expo/vector-icons';
import { AppScreen, ActionButton, LoadingPanel, PageHeading, StatePanel, Surface } from '@/src/components/ui';
import { hasPermission } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

type Tab = 'menu' | 'orders' | 'reservations';
const ORDER_NEXT: Record<string, string> = { received: 'preparing', preparing: 'ready', ready: 'completed', out_for_delivery: 'delivered' };
const ORDER_LABEL: Record<string, string> = { received: 'Reçue', preparing: 'En préparation', ready: 'Prête', out_for_delivery: 'En livraison', delivered: 'Livrée', completed: 'Terminée', cancelled: 'Annulée' };
const RES_LABEL: Record<string, string> = { pending: 'En attente', confirmed: 'Confirmée', seated: 'Installé', completed: 'Terminée', cancelled: 'Annulée', no_show: 'Absent' };
const TABLE_LABEL: Record<string, string> = { available: 'Disponible', occupied: 'Occupée', reserved: 'Réservée', cleaning: 'Nettoyage', out_of_service: 'Hors service' };

export default function RestaurantScreen() {
  const colors = useColors();
  const router = useRouter();
  const queryClient = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const [tab, setTab] = useState<Tab>('menu');
  const [categoryName, setCategoryName] = useState('');
  const [itemName, setItemName] = useState('');
  const [itemPrice, setItemPrice] = useState('');
  const [itemDescription, setItemDescription] = useState('');
  const [itemCategoryId, setItemCategoryId] = useState<string | null>(null);
  const [editingItemId, setEditingItemId] = useState<string | null>(null);
  const [editingItemAvailable, setEditingItemAvailable] = useState(true);
  const [tableName, setTableName] = useState('');
  const [tableSeats, setTableSeats] = useState('4');
  const tenantId = activeWorkspace?.id;
  const menuAllowed = Boolean(activeWorkspace && hasPermission(activeWorkspace, 'menu.manage'));
  const ordersAllowed = Boolean(activeWorkspace && (hasPermission(activeWorkspace, 'orders.view') || hasPermission(activeWorkspace, 'kitchen.view')));
  const reservationsAllowed = Boolean(activeWorkspace && hasPermission(activeWorkspace, 'reservations.manage'));

  const menuQuery = useQuery({
    queryKey: ['mobile-restaurant-menu', tenantId],
    enabled: Boolean(tenantId && menuAllowed),
    queryFn: async () => {
      const db = requireSupabase();
      const [cats, items] = await Promise.all([
        db.from('menu_categories').select('id,name,sort').eq('tenant_id', tenantId!).order('sort'),
        db.from('menu_items').select('id,category_id,name,description,price,image_url,allergens,available,sort').eq('tenant_id', tenantId!).order('sort'),
      ]);
      if (cats.error) throw cats.error;
      if (items.error) throw items.error;
      return { categories: cats.data ?? [], items: items.data ?? [] };
    },
    staleTime: 15000,
  });
  const ordersQuery = useQuery({
    queryKey: ['mobile-restaurant-orders', tenantId],
    enabled: Boolean(tenantId && ordersAllowed),
    queryFn: async () => {
      const { data, error } = await requireSupabase().from('orders').select('id,number,type,status,customer_name,customer_phone,table_label,items,total,payment_status,payment_mode,payment_flow,payment_method,created_at,notes').eq('tenant_id', tenantId!).in('status', ['received','preparing','ready','out_for_delivery','delivered','completed','cancelled']).order('created_at', { ascending: false }).limit(100);
      if (error) throw error;
      return (data ?? []).filter((o: any) => o.status === 'cancelled' || (o.payment_flow ? o.payment_flow === 'cash' : o.payment_method === 'cash') || o.payment_status === 'paid');
    },
    staleTime: 10000,
    refetchInterval: 20000,
  });
  const reservationsQuery = useQuery({
    queryKey: ['mobile-restaurant-reservations', tenantId],
    enabled: Boolean(tenantId && reservationsAllowed),
    queryFn: async () => {
      const from = new Date(); from.setHours(0,0,0,0);
      const db = requireSupabase();
      const [reservations, tables] = await Promise.all([
        db.from('reservations').select('id,customer_name,phone,party_size,starts_at,table_id,status,notes').eq('tenant_id', tenantId!).gte('starts_at', from.toISOString()).order('starts_at'),
        db.from('dining_tables').select('id,label,seats,status').eq('tenant_id', tenantId!).order('label'),
      ]);
      if (reservations.error) throw reservations.error;
      if (tables.error) throw tables.error;
      return { reservations: reservations.data ?? [], tables: tables.data ?? [] };
    },
    staleTime: 15000,
  });

  const refresh = async () => {
    await Promise.all([menuQuery.refetch(), ordersQuery.refetch(), reservationsQuery.refetch()]);
  };
  const invalidate = (key: string) => queryClient.invalidateQueries({ queryKey: [key, tenantId] });
  const createCategory = async () => {
    if (!categoryName.trim() || !tenantId) return;
    const { error } = await requireSupabase().from('menu_categories').insert({ tenant_id: tenantId, name: categoryName.trim(), sort: menuQuery.data?.categories.length ?? 0 });
    if (error) return Alert.alert('Impossible d’ajouter la catégorie', error.message);
    setCategoryName('');
    invalidate('mobile-restaurant-menu');
  };
  const createItem = async () => {
    const price = Number(itemPrice.replace(',', '.'));
    if (!itemName.trim() || !Number.isFinite(price) || price < 0 || !tenantId) {
      Alert.alert('Informations incomplètes', 'Renseignez le nom du plat et un prix valide.');
      return;
    }
    const payload = {
      tenant_id: tenantId, category_id: itemCategoryId, name: itemName.trim(), description: itemDescription.trim(),
      price, available: editingItemId ? editingItemAvailable : true, allergens: [], sort: menuQuery.data?.items.length ?? 0,
    };
    const result = editingItemId
      ? await requireSupabase().from('menu_items').update(payload).eq('id', editingItemId).eq('tenant_id', tenantId!)
      : await requireSupabase().from('menu_items').insert(payload);
    if (result.error) return Alert.alert('Enregistrement impossible', result.error.message);
    setItemName(''); setItemPrice(''); setItemDescription(''); setItemCategoryId(null); setEditingItemId(null); setEditingItemAvailable(true);
    invalidate('mobile-restaurant-menu');
  };
  const toggleItem = async (id: string, available: boolean) => {
    const { error } = await requireSupabase().from('menu_items').update({ available: !available }).eq('id', id).eq('tenant_id', tenantId!);
    if (error) Alert.alert('Mise à jour impossible', error.message);
    else invalidate('mobile-restaurant-menu');
  };
  const updateOrder = async (id: string, status: string) => {
    const { error } = await requireSupabase().from('orders').update({ status }).eq('id', id).eq('tenant_id', tenantId!);
    if (error) Alert.alert('Commande non modifiée', error.message);
    else invalidate('mobile-restaurant-orders');
  };
  const updateReservation = async (id: string, patch: Record<string, unknown>) => {
    const { error } = await requireSupabase().from('reservations').update(patch).eq('id', id).eq('tenant_id', tenantId!);
    if (error) Alert.alert('Réservation non modifiée', error.message);
    else invalidate('mobile-restaurant-reservations');
  };
  const addTable = async () => {
    const seats = Number(tableSeats);
    if (!tableName.trim() || !Number.isInteger(seats) || seats < 1 || seats > 50 || !tenantId) {
      Alert.alert('Table invalide', 'Indiquez un nom et une capacité entre 1 et 50 places.');
      return;
    }
    const { error } = await requireSupabase().from('dining_tables').insert({ tenant_id: tenantId, label: tableName.trim(), seats });
    if (error) Alert.alert('Ajout impossible', 'Cette table existe déjà ou les droits sont insuffisants.');
    else { setTableName(''); invalidate('mobile-restaurant-reservations'); }
  };
  const updateTable = async (id: string, status: string) => {
    const { error } = await requireSupabase().from('dining_tables').update({ status }).eq('id', id).eq('tenant_id', tenantId!);
    if (error) Alert.alert('État non modifié', error.message);
    else invalidate('mobile-restaurant-reservations');
  };

  if (!activeWorkspace || activeWorkspace.sector !== 'restaurant') {
    return <AppScreen><StatePanel icon="coffee" title="Espace restaurant requis" message="Sélectionnez un espace ElooGo de secteur Restaurant pour accéder à ses opérations." /></AppScreen>;
  }
  const tabs: { id: Tab; label: string; allowed: boolean; icon: keyof typeof Feather.glyphMap }[] = [
    { id: 'menu', label: 'Carte', allowed: menuAllowed, icon: 'book-open' },
    { id: 'orders', label: 'Commandes', allowed: ordersAllowed, icon: 'shopping-bag' },
    { id: 'reservations', label: 'Salle', allowed: reservationsAllowed, icon: 'calendar' },
  ];
  const visibleTabs = tabs.filter(t => t.allowed);
  const currentTab = visibleTabs.some(t => t.id === tab) ? tab : visibleTabs[0]?.id;
  const error = currentTab === 'menu' ? menuQuery.error : currentTab === 'orders' ? ordersQuery.error : reservationsQuery.error;
  const loading = currentTab === 'menu' ? menuQuery.isLoading : currentTab === 'orders' ? ordersQuery.isLoading : reservationsQuery.isLoading;

  return (
    <AppScreen refreshControl={<RefreshControl refreshing={menuQuery.isFetching || ordersQuery.isFetching || reservationsQuery.isFetching} onRefresh={() => void refresh()} tintColor={colors.accentForeground} />}>
      <PageHeading eyebrow={activeWorkspace.name} title="Gestion du restaurant" subtitle="Carte, commandes et réservations synchronisées avec votre espace ElooGo." />
      <View style={styles.tabs}>{hasPermission(activeWorkspace, 'inventory.manage') ? <ActionButton label="Stocks & ingrédients" icon="package" variant="secondary" onPress={() => router.push('/restaurant-stock' as any)} /> : null}{hasPermission(activeWorkspace, 'cash.manage') ? <ActionButton label="Caisse & clôture" icon="dollar-sign" variant="secondary" onPress={() => router.push('/restaurant-cash' as any)} /> : null}</View>
      {visibleTabs.length > 0 ? <View style={styles.tabs}>{visibleTabs.map(t => <Pressable key={t.id} onPress={() => setTab(t.id)} style={[styles.tab, { backgroundColor: currentTab === t.id ? colors.accent : colors.card, borderColor: colors.border }]}><Feather name={t.icon} size={15} color={currentTab === t.id ? colors.accentForeground : colors.foreground} /><Text style={{ color: currentTab === t.id ? colors.accentForeground : colors.foreground, fontFamily: 'Inter_600SemiBold', fontSize: 12 }}>{t.label}</Text></Pressable>)}</View> : <StatePanel icon="lock" title="Aucun accès opérationnel" message="Votre rôle ne dispose pas des autorisations Carte, Commandes ou Réservations." />}
      {currentTab && loading ? <LoadingPanel label="Chargement des opérations…" /> : null}
      {error ? <StatePanel icon="wifi-off" title="Données indisponibles" message="Vérifiez la connexion et actualisez pour réessayer." action={<ActionButton label="Réessayer" icon="refresh-cw" variant="quiet" onPress={() => void refresh()} />} /> : null}

      {currentTab === 'menu' && menuAllowed && menuQuery.data ? <>
        <Surface style={styles.form}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Ajouter une catégorie</Text>
          <TextInput value={categoryName} onChangeText={setCategoryName} placeholder="Ex. Entrées, Grillades, Boissons" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
          <ActionButton label="Ajouter la catégorie" icon="plus" onPress={() => void createCategory()} disabled={!categoryName.trim()} />
        </Surface>
        <Surface style={styles.form}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{editingItemId ? "Modifier le plat" : "Ajouter un plat"}</Text>
          <TextInput value={itemName} onChangeText={setItemName} placeholder="Nom du plat" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
          <TextInput value={itemPrice} onChangeText={setItemPrice} placeholder="Prix" keyboardType="decimal-pad" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
          <TextInput value={itemDescription} onChangeText={setItemDescription} placeholder="Description (facultatif)" placeholderTextColor={colors.mutedForeground} multiline style={[styles.input, styles.multiline, { color: colors.foreground, borderColor: colors.border }]} />
          <View style={styles.tabs}><Pressable onPress={() => setItemCategoryId(null)} style={[styles.option,{borderColor:itemCategoryId===null?colors.accentForeground:colors.border,backgroundColor:itemCategoryId===null?colors.accent:colors.card}]}><Text style={{color:itemCategoryId===null?colors.accentForeground:colors.foreground,fontSize:11}}>Sans catégorie</Text></Pressable>{menuQuery.data.categories.map(category => <Pressable key={category.id} onPress={() => setItemCategoryId(category.id)} style={[styles.option,{borderColor:itemCategoryId===category.id?colors.accentForeground:colors.border,backgroundColor:itemCategoryId===category.id?colors.accent:colors.card}]}><Text style={{color:itemCategoryId===category.id?colors.accentForeground:colors.foreground,fontSize:11}}>{category.name}</Text></Pressable>)}</View>
          <ActionButton label={editingItemId ? "Enregistrer les modifications" : "Enregistrer le plat"} icon="check" onPress={() => void createItem()} disabled={!itemName.trim() || !itemPrice.trim()} />
          {editingItemId ? <ActionButton label="Annuler la modification" variant="quiet" onPress={() => { setEditingItemId(null); setItemName(""); setItemPrice(""); setItemDescription(""); setItemCategoryId(null); setEditingItemAvailable(true); }} /> : null}
        </Surface>
        {(menuQuery.data.categories.length ? menuQuery.data.categories : [{ id: null, name: 'Carte complète' }]).map(category => {
          const items = menuQuery.data.items.filter(item => !category.id || item.category_id === category.id);
          return <View key={category.id ?? 'all'} style={styles.section}>
            <Text style={[styles.sectionTitle, { color: colors.foreground }]}>{category.name} · {items.length}</Text>
            {items.map(item => <Surface key={item.id} style={styles.row}>
              <View style={styles.rowCopy}><Text style={[styles.rowTitle, { color: colors.foreground }]}>{item.name}</Text><Text style={[styles.meta, { color: colors.mutedForeground }]}>{Number(item.price).toLocaleString('fr-FR')} {activeWorkspace.currency} · {item.available ? 'Disponible' : 'Indisponible'}</Text>{item.description ? <Text style={[styles.meta, { color: colors.mutedForeground }]}>{item.description}</Text> : null}</View>
              <View style={{ gap: 6 }}><ActionButton label="Modifier" icon="edit-2" variant="quiet" onPress={() => { setEditingItemId(item.id); setItemName(item.name); setItemPrice(String(item.price)); setItemDescription(item.description ?? ""); setItemCategoryId(item.category_id); setEditingItemAvailable(item.available); }} /><ActionButton label={item.available ? 'Désactiver' : 'Activer'} variant="quiet" onPress={() => void toggleItem(item.id, item.available)} /></View>
            </Surface>)}
          </View>;
        })}
      </> : null}

      {currentTab === 'orders' && ordersAllowed && ordersQuery.data ? <View style={styles.section}>
        {ordersQuery.data.length === 0 ? <StatePanel icon="inbox" title="Aucune commande" message="Les nouvelles commandes apparaîtront ici." /> : ordersQuery.data.map(order => {
          const next = ORDER_NEXT[order.status];
          const isCashOrder = order.payment_flow ? order.payment_flow === 'cash' : order.payment_method === 'cash';
          const paymentPending = !isCashOrder && order.payment_status !== 'paid' && order.status !== 'cancelled';
          return <Surface key={order.id} style={styles.orderCard}>
            <View style={styles.rowBetween}><Text style={[styles.rowTitle, { color: colors.foreground }]}>Commande #{order.number}</Text><Text style={[styles.meta, { color: colors.mutedForeground }]}>{ORDER_LABEL[order.status] ?? order.status}</Text></View>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{order.customer_name} · {order.type === 'dine_in' ? 'Sur place' : order.type === 'takeaway' ? 'À emporter' : 'Livraison'}{order.table_label ? ' · Table '+order.table_label : ''}</Text>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{(Array.isArray(order.items) ? order.items : []).map((i: any) => (i.qty ?? 1)+' × '+i.name).join(' · ')}</Text>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>{Number(order.total).toLocaleString('fr-FR')} {activeWorkspace.currency}</Text>
            {paymentPending ? <Text style={[styles.warning, { color: colors.destructive }]}>Paiement en attente de confirmation : ne préparez pas cette commande.</Text> : next && (hasPermission(activeWorkspace, 'kitchen.view') || hasPermission(activeWorkspace, 'orders.manage')) ? <ActionButton label={next === 'preparing' ? 'Commencer la préparation' : next === 'ready' ? 'Marquer prête' : next === 'delivered' ? 'Confirmer la livraison' : 'Terminer'} icon="check" onPress={() => void updateOrder(order.id, next)} /> : null}
          </Surface>;
        })}
      </View> : null}

      {currentTab === 'reservations' && reservationsAllowed && reservationsQuery.data ? <>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Réservations à venir</Text>
          {reservationsQuery.data.reservations.length === 0 ? <Text style={[styles.meta, { color: colors.mutedForeground }]}>Aucune réservation à venir.</Text> : reservationsQuery.data.reservations.map(r => <Surface key={r.id} style={styles.orderCard}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>{r.customer_name} · {r.party_size} personne(s)</Text>
            <Text style={[styles.meta, { color: colors.mutedForeground }]}>{new Date(r.starts_at).toLocaleString('fr-FR')} · {r.phone}</Text>
            <View style={styles.tabs}>{['pending','confirmed','seated','completed','cancelled','no_show'].map(s => <Pressable key={s} onPress={() => void updateReservation(r.id, { status: s })} style={[styles.option, { borderColor: r.status === s ? colors.accentForeground : colors.border, backgroundColor: r.status === s ? colors.accent : colors.card }]}><Text style={{ color: r.status === s ? colors.accentForeground : colors.foreground, fontSize: 11 }}>{RES_LABEL[s]}</Text></Pressable>)}</View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabs}>{reservationsQuery.data.tables.map(tb => <Pressable key={tb.id} onPress={() => void updateReservation(r.id, { table_id: tb.id })} style={[styles.option, { borderColor: r.table_id === tb.id ? colors.accentForeground : colors.border }]}><Text style={{ color: colors.foreground, fontSize: 11 }}>{tb.label} ({tb.seats})</Text></Pressable>)}</ScrollView>
          </Surface>)}
        </View>
        <View style={styles.section}>
          <Text style={[styles.sectionTitle, { color: colors.foreground }]}>Plan de salle</Text>
          <Surface style={styles.form}>
            <TextInput value={tableName} onChangeText={setTableName} placeholder="Nom de la table" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
            <TextInput value={tableSeats} onChangeText={setTableSeats} keyboardType="number-pad" placeholder="Places" placeholderTextColor={colors.mutedForeground} style={[styles.input, { color: colors.foreground, borderColor: colors.border }]} />
            <ActionButton label="Ajouter une table" icon="plus" onPress={() => void addTable()} />
          </Surface>
          <View style={styles.grid}>{reservationsQuery.data.tables.map(tb => <Surface key={tb.id} style={styles.tableCard}>
            <Text style={[styles.rowTitle, { color: colors.foreground }]}>{tb.label}</Text><Text style={[styles.meta, { color: colors.mutedForeground }]}>{tb.seats} places · {TABLE_LABEL[tb.status] ?? tb.status}</Text>
            <View style={styles.tabs}>{Object.entries(TABLE_LABEL).map(([s, label]) => <Pressable key={s} onPress={() => void updateTable(tb.id, s)} style={[styles.option, { borderColor: tb.status === s ? colors.accentForeground : colors.border }]}><Text style={{ color: colors.foreground, fontSize: 10 }}>{label}</Text></Pressable>)}</View>
          </Surface>)}</View>
        </View>
      </> : null}
    </AppScreen>
  );
}

const styles = StyleSheet.create({
  tabs: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  tab: { borderWidth: 1, borderRadius: 12, paddingHorizontal: 13, paddingVertical: 10, flexDirection: 'row', alignItems: 'center', gap: 7 },
  section: { gap: 10 },
  sectionTitle: { fontFamily: 'Inter_700Bold', fontSize: 15 },
  form: { gap: 10, padding: 14 },
  input: { borderWidth: 1, borderRadius: 11, paddingHorizontal: 12, paddingVertical: 11, fontFamily: 'Inter_400Regular', fontSize: 13 },
  multiline: { minHeight: 74, textAlignVertical: 'top' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 13 },
  rowCopy: { flex: 1, gap: 4 },
  rowTitle: { fontFamily: 'Inter_700Bold', fontSize: 14 },
  meta: { fontFamily: 'Inter_400Regular', fontSize: 11, lineHeight: 16 },
  orderCard: { gap: 9, padding: 14 },
  rowBetween: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 8 },
  warning: { fontFamily: 'Inter_600SemiBold', fontSize: 11, lineHeight: 16 },
  option: { borderWidth: 1, borderRadius: 9, paddingHorizontal: 9, paddingVertical: 7 },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  tableCard: { minWidth: '47%', flexGrow: 1, gap: 7, padding: 12 },
});

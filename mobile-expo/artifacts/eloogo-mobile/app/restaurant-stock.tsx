import React, { useState } from 'react';
import { Alert, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppScreen, ActionButton, LoadingPanel, PageHeading, StatePanel, Surface } from '@/src/components/ui';
import { hasPermission } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function RestaurantStockScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const tenantId = activeWorkspace?.id;
  const allowed = Boolean(activeWorkspace && activeWorkspace.sector === 'restaurant' && hasPermission(activeWorkspace, 'inventory.manage'));
  const [name, setName] = useState('');
  const [unit, setUnit] = useState('');
  const [quantity, setQuantity] = useState('0');
  const [cost, setCost] = useState('0');
  const [movement, setMovement] = useState<Record<string,string>>({});
  const query = useQuery({
    queryKey: ['mobile-restaurant-stock', tenantId],
    enabled: Boolean(tenantId && allowed),
    queryFn: async () => {
      const db = requireSupabase();
      const [ingredients, ledger] = await Promise.all([
        db.from('restaurant_ingredients').select('id,name,unit,stock_quantity,min_stock_quantity,unit_cost,supplier,active').eq('tenant_id', tenantId!).order('name'),
        db.from('restaurant_ingredient_movements').select('id,ingredient_id,direction,quantity,unit_cost,reason,created_at').eq('tenant_id', tenantId!).order('created_at', { ascending: false }).limit(40),
      ]);
      if (ingredients.error) throw ingredients.error;
      if (ledger.error) throw ledger.error;
      return { ingredients: ingredients.data ?? [], ledger: ledger.data ?? [] };
    },
    staleTime: 15000,
  });
  const refresh = () => queryClient.invalidateQueries({ queryKey: ['mobile-restaurant-stock', tenantId] });
  const addIngredient = async () => {
    const initial = Number(quantity.replace(',', '.')), unitCost = Number(cost.replace(',', '.'));
    if (!name.trim() || !unit.trim() || !Number.isFinite(initial) || initial < 0 || !Number.isFinite(unitCost) || unitCost < 0 || !tenantId) {
      Alert.alert('Informations invalides', 'Renseignez le nom, l’unité, un stock initial et un coût unitaire valides.');
      return;
    }
    const { data, error } = await requireSupabase().from('restaurant_ingredients').insert({ tenant_id: tenantId, name: name.trim(), unit: unit.trim(), stock_quantity: 0, unit_cost: unitCost, active: true }).select('id').single();
    if (error) return Alert.alert('Création impossible', error.message);
    if (initial > 0) {
      const result = await requireSupabase().from('restaurant_ingredient_movements').insert({ tenant_id: tenantId, ingredient_id: data.id, direction: 'in', quantity: initial, unit_cost: unitCost, reason: 'Stock initial' });
      if (result.error) return Alert.alert('Stock initial non enregistré', result.error.message);
    }
    setName(''); setUnit(''); setQuantity('0'); setCost('0'); refresh();
  };
  const addMovement = async (id: string, direction: 'in'|'out'|'waste') => {
    const value = movement[id] ?? '';
    const amount = Number(value.replace(',', '.'));
    if (!Number.isFinite(amount) || amount <= 0 || !tenantId) return Alert.alert('Quantité invalide', 'Saisissez une quantité supérieure à zéro.');
    const ingredient = query.data?.ingredients.find(i => i.id === id);
    const { error } = await requireSupabase().from('restaurant_ingredient_movements').insert({ tenant_id: tenantId, ingredient_id: id, direction, quantity: amount, unit_cost: Number(ingredient?.unit_cost ?? 0), reason: direction === 'in' ? 'Réapprovisionnement' : direction === 'waste' ? 'Perte / gaspillage' : 'Sortie de stock' });
    if (error) Alert.alert('Mouvement refusé', error.message);
    else { setMovement(v => ({ ...v, [id]: '' })); refresh(); }
  };
  if (!allowed) return <AppScreen><StatePanel icon="lock" title="Accès non autorisé" message="La gestion du stock nécessite l’autorisation de gestion d’inventaire dans cet espace." /></AppScreen>;
  return <AppScreen refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void refresh()} tintColor={colors.accentForeground} />}>
    <PageHeading eyebrow={activeWorkspace?.name ?? 'Restaurant'} title="Stocks & ingrédients" subtitle="Suivez les quantités et enregistrez chaque entrée, sortie ou perte. Les mouvements mettent à jour le stock via les règles de la base ElooGo." />
    {query.isLoading ? <LoadingPanel label="Chargement du stock…" /> : null}
    {query.error ? <StatePanel icon="wifi-off" title="Stock indisponible" message="Réessayez après avoir vérifié votre connexion." action={<ActionButton label="Réessayer" icon="refresh-cw" onPress={() => void refresh()} />} /> : null}
    <Surface style={styles.form}>
      <Text style={[styles.heading,{color:colors.foreground}]}>Nouvel ingrédient</Text>
      <TextInput value={name} onChangeText={setName} placeholder="Nom de l’ingrédient" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <View style={styles.inline}><TextInput value={unit} onChangeText={setUnit} placeholder="Unité (kg, L, pièce…)" placeholderTextColor={colors.mutedForeground} style={[styles.input,styles.flex,{color:colors.foreground,borderColor:colors.border}]} /><TextInput value={quantity} onChangeText={setQuantity} keyboardType="decimal-pad" placeholder="Stock initial" placeholderTextColor={colors.mutedForeground} style={[styles.input,styles.flex,{color:colors.foreground,borderColor:colors.border}]} /></View>
      <TextInput value={cost} onChangeText={setCost} keyboardType="decimal-pad" placeholder="Coût unitaire" placeholderTextColor={colors.mutedForeground} style={[styles.input,{color:colors.foreground,borderColor:colors.border}]} />
      <ActionButton label="Créer l’ingrédient" icon="plus" onPress={() => void addIngredient()} />
    </Surface>
    <View style={styles.section}><Text style={[styles.heading,{color:colors.foreground}]}>Inventaire</Text>
      {(query.data?.ingredients ?? []).map(i => <Surface key={i.id} style={styles.card}>
        <View style={styles.inline}><View style={styles.flex}><Text style={[styles.name,{color:colors.foreground}]}>{i.name}</Text><Text style={[styles.meta,{color:colors.mutedForeground}]}>Coût unitaire : {Number(i.unit_cost).toLocaleString('fr-FR')}</Text></View><Text style={[styles.stock,{color:Number(i.stock_quantity)<=Number(i.min_stock_quantity)?colors.destructive:colors.success}]}>{Number(i.stock_quantity)} {i.unit}</Text></View>
        <View style={styles.inline}><TextInput value={movement[i.id] ?? ''} onChangeText={v => setMovement(old => ({...old,[i.id]:v}))} keyboardType="decimal-pad" placeholder="Quantité" placeholderTextColor={colors.mutedForeground} style={[styles.input,styles.flex,{color:colors.foreground,borderColor:colors.border}]} /><ActionButton label="Entrée" size="sm" onPress={() => void addMovement(i.id,'in')} /><ActionButton label="Sortie" size="sm" variant="quiet" onPress={() => void addMovement(i.id,'out')} /></View>
        <ActionButton label="Déclarer une perte" size="sm" variant="quiet" onPress={() => void addMovement(i.id,'waste')} />
      </Surface>)}
      {(query.data?.ingredients.length ?? 0) === 0 && !query.isLoading ? <Text style={[styles.meta,{color:colors.mutedForeground}]}>Aucun ingrédient enregistré.</Text> : null}
    </View>
    <View style={styles.section}><Text style={[styles.heading,{color:colors.foreground}]}>Derniers mouvements</Text>
      {(query.data?.ledger ?? []).map(m => <Surface key={m.id} style={styles.ledger}><Text style={[styles.name,{color:colors.foreground}]}>{query.data?.ingredients.find(i=>i.id===m.ingredient_id)?.name ?? 'Ingrédient'} · {m.direction === 'in' ? 'Entrée' : m.direction === 'waste' ? 'Perte' : 'Sortie'}</Text><Text style={[styles.meta,{color:colors.mutedForeground}]}>{m.quantity} · {m.reason} · {new Date(m.created_at).toLocaleString('fr-FR')}</Text></Surface>)}
    </View>
  </AppScreen>;
}
const styles=StyleSheet.create({form:{gap:10,padding:14},section:{gap:10},heading:{fontFamily:'Inter_700Bold',fontSize:15},input:{borderWidth:1,borderRadius:10,paddingHorizontal:11,paddingVertical:10,fontFamily:'Inter_400Regular',fontSize:13},inline:{flexDirection:'row',alignItems:'center',gap:8},flex:{flex:1,minWidth:0},card:{gap:10,padding:13},name:{fontFamily:'Inter_700Bold',fontSize:14},meta:{fontFamily:'Inter_400Regular',fontSize:11,lineHeight:16},stock:{fontFamily:'Inter_700Bold',fontSize:15},ledger:{gap:4,padding:12}});

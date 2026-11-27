import React, { useState } from 'react';
import { Alert, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { AppScreen, ActionButton, LoadingPanel, PageHeading, StatePanel, Surface } from '@/src/components/ui';
import { hasPermission } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

const FILTERS = [
  { id: 'active', label: 'En cours', statuses: ['received','preparing','ready','out_for_delivery'] },
  { id: 'done', label: 'Terminées', statuses: ['delivered','completed'] },
  { id: 'cancelled', label: 'Annulées', statuses: ['cancelled'] },
];
const NEXT: Record<string,Record<string,string>> = {
  dine_in: { received: 'preparing', preparing: 'ready', ready: 'completed' },
  takeaway: { received: 'preparing', preparing: 'ready', ready: 'completed' },
  delivery: { received: 'preparing', preparing: 'ready', ready: 'out_for_delivery', out_for_delivery: 'delivered' },
};
const LABEL: Record<string,string> = { received:'Reçue', preparing:'En préparation', ready:'Prête à expédier', out_for_delivery:'En livraison', delivered:'Livrée', completed:'Terminée', cancelled:'Annulée' };

export default function OrdersScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const { activeWorkspace } = useWorkspace();
  const tenantId = activeWorkspace?.id;
  const canView = Boolean(activeWorkspace && hasPermission(activeWorkspace,'orders.view'));
  const canManage = Boolean(activeWorkspace && hasPermission(activeWorkspace,'orders.manage'));
  const [filter,setFilter] = useState('active');
  const query = useQuery({
    queryKey: ['mobile-business-orders',tenantId],
    enabled: Boolean(tenantId && canView),
    queryFn: async () => {
      const { data,error } = await requireSupabase().from('orders').select('id,number,type,status,customer_name,customer_phone,table_label,items,total,subtotal,delivery_fee,discount,payment_status,payment_flow,payment_method,payment_mode,payment_reference,delivery_address,notes,created_at').eq('tenant_id',tenantId!).order('created_at',{ascending:false}).limit(200);
      if(error) throw error;
      return (data ?? []).filter((o:any) => o.status === 'cancelled' || (o.payment_flow ? o.payment_flow === 'cash' : o.payment_method === 'cash') || o.payment_status === 'paid');
    },
    staleTime:10000,
    refetchInterval:20000,
  });
  const refresh = () => qc.invalidateQueries({queryKey:['mobile-business-orders',tenantId]});
  const updateStatus = async (id:string,status:string) => {
    const {error} = await requireSupabase().from('orders').update({status}).eq('id',id).eq('tenant_id',tenantId!);
    if(error) throw error;
    refresh();
  };
  if(!activeWorkspace || !['commerce','fashion','retail','shop'].includes(activeWorkspace.sector)) {
    return <AppScreen><StatePanel icon="shopping-bag" title="Espace boutique requis" message="Cette page est réservée aux espaces Commerce et Mode." /></AppScreen>;
  }
  if(!canView) return <AppScreen><StatePanel icon="lock" title="Accès non autorisé" message="Votre rôle ne dispose pas de l’autorisation de consulter les commandes." /></AppScreen>;
  const statuses = FILTERS.find(f=>f.id===filter)?.statuses ?? FILTERS[0].statuses;
  const rows = (query.data ?? []).filter(o=>statuses.includes(o.status));
  return <AppScreen refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void refresh()} tintColor={colors.accentForeground} />}>
    <PageHeading eyebrow={activeWorkspace.name} title="Commandes clients" subtitle="Commandes reçues depuis votre boutique, avec contrôle du statut de paiement." />
    <View style={styles.filters}>{FILTERS.map(f=><ActionButton key={f.id} label={f.label} variant={filter===f.id?'primary':'quiet'} onPress={()=>setFilter(f.id)} />)}</View>
    {query.isLoading ? <LoadingPanel label="Chargement des commandes…" /> : null}
    {query.error ? <StatePanel icon="wifi-off" title="Commandes indisponibles" message="Vérifiez votre connexion puis réessayez." action={<ActionButton label="Réessayer" icon="refresh-cw" onPress={() => void refresh()} />} /> : null}
    {!query.isLoading && !query.error && rows.length===0 ? <StatePanel icon="inbox" title="Aucune commande" message="Aucune commande ne correspond à ce filtre." /> : null}
    <View style={styles.list}>{rows.map(order=>{
      const isCash = order.payment_flow ? order.payment_flow === 'cash' : order.payment_method === 'cash';
      const paymentPending = !isCash && order.payment_status !== 'paid' && order.status !== 'cancelled';
      const next = NEXT[order.type]?.[order.status];
      const items = Array.isArray(order.items) ? order.items as any[] : [];
      return <Surface key={order.id} style={styles.card}>
        <View style={styles.top}><Text style={[styles.title,{color:colors.foreground}]}>Commande #{order.number}</Text><Text style={[styles.status,{color:colors.accentForeground}]}>{LABEL[order.status]??order.status}</Text></View>
        <Text style={[styles.meta,{color:colors.mutedForeground}]}>{order.customer_name} · {order.customer_phone}</Text>
        <Text style={[styles.meta,{color:colors.mutedForeground}]}>{new Date(order.created_at).toLocaleString('fr-FR')}{order.delivery_address?' · '+order.delivery_address:''}</Text>
        <View style={styles.items}>{items.map((item:any,index:number)=><Text key={index} style={[styles.meta,{color:colors.foreground}]}>{item.qty??1} × {item.name}</Text>)}</View>
        <Text style={[styles.total,{color:colors.foreground}]}>{Number(order.total).toLocaleString('fr-FR')} {activeWorkspace.currency}</Text>
        <Text style={[styles.meta,{color:paymentPending?colors.destructive:colors.success}]}>{paymentPending?'Paiement non confirmé — traitement bloqué':'Paiement : '+(order.payment_status==='paid'?'confirmé':isCash?'à encaisser':'confirmé')}</Text>
        {order.notes ? <Text style={[styles.meta,{color:colors.mutedForeground}]}>Note : {order.notes}</Text> : null}
        {paymentPending ? <Text style={[styles.warning,{color:colors.destructive}]}>Ne préparez pas et n’expédiez pas cette commande avant confirmation effective du paiement.</Text> : canManage && next ? <ActionButton label={next==='preparing'?'Préparer la commande':next==='ready'?'Marquer prête':next==='out_for_delivery'?'Confirmer la prise en charge':'Confirmer la livraison'} icon="check" onPress={()=>void updateStatus(order.id,next).catch(e=>Alert.alert('Mise à jour impossible',e instanceof Error ? e.message : 'Réessayez dans un instant.'))} /> : null}
      </Surface>;
    })}</View>
  </AppScreen>;
}
const styles=StyleSheet.create({filters:{flexDirection:'row',flexWrap:'wrap',gap:7},list:{gap:10},card:{gap:8,padding:14},top:{flexDirection:'row',alignItems:'center',justifyContent:'space-between',gap:8},title:{fontFamily:'Inter_700Bold',fontSize:14},status:{fontFamily:'Inter_600SemiBold',fontSize:11},meta:{fontFamily:'Inter_400Regular',fontSize:11,lineHeight:16},items:{gap:4,paddingVertical:5},total:{fontFamily:'Inter_700Bold',fontSize:15},warning:{fontFamily:'Inter_600SemiBold',fontSize:11,lineHeight:16}});

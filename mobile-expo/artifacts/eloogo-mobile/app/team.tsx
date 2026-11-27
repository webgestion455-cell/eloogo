import React from 'react';
import { Alert, Linking, RefreshControl, StyleSheet, Text, View } from 'react-native';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { Feather } from '@expo/vector-icons';
import { AppScreen, ActionButton, LoadingPanel, PageHeading, StatePanel, Surface } from '@/src/components/ui';
import { hasPermission, roleLabel } from '@/src/lib/data';
import { requireSupabase } from '@/src/lib/supabase';
import { useAuth } from '@/src/providers/auth-provider';
import { useWorkspace } from '@/src/providers/workspace-provider';
import { useColors } from '@/hooks/useColors';

export default function TeamScreen() {
  const colors = useColors();
  const qc = useQueryClient();
  const { user } = useAuth();
  const { activeWorkspace } = useWorkspace();
  const tenantId = activeWorkspace?.id;
  const allowed = Boolean(activeWorkspace && hasPermission(activeWorkspace, 'team.manage'));
  const query = useQuery({
    queryKey: ['mobile-team', tenantId],
    enabled: Boolean(tenantId && allowed),
    queryFn: async () => {
      const db = requireSupabase();
      const [members, invitations, permissions] = await Promise.all([
        db.from('tenant_members').select('id,user_id,role,display_name,created_at').eq('tenant_id', tenantId!).order('created_at'),
        db.from('invitations').select('id,email,role,expires_at,accepted_at').eq('tenant_id', tenantId!).is('accepted_at', null).order('created_at', { ascending: false }),
        db.from('role_permissions').select('role').eq('sector', activeWorkspace!.sector),
      ]);
      if (members.error) throw members.error;
      if (invitations.error) throw invitations.error;
      if (permissions.error) throw permissions.error;
      const roles = [...new Set((permissions.data ?? []).map(row => row.role).filter(role => role !== 'owner'))].sort();
      return { members: members.data ?? [], invitations: invitations.data ?? [], roles };
    },
    staleTime: 15000,
  });
  const refresh = () => qc.invalidateQueries({ queryKey: ['mobile-team', tenantId] });
  const changeRole = async (memberId: string, role: string) => {
    const { error } = await requireSupabase().from('tenant_members').update({ role }).eq('id', memberId).eq('tenant_id', tenantId!);
    if (error) Alert.alert('Rôle non modifié', error.message);
    else refresh();
  };
  const removeMember = (memberId: string, label: string) => Alert.alert('Retirer ce membre ?', 'L’accès à cet espace sera révoqué pour '+label+'.', [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Retirer', style: 'destructive', onPress: () => { void (async () => {
      const { error } = await requireSupabase().from('tenant_members').delete().eq('id', memberId).eq('tenant_id', tenantId!);
      if (error) Alert.alert('Retrait impossible', error.message); else refresh();
    })(); } },
  ]);
  const revokeInvite = (id: string, email: string) => Alert.alert('Révoquer l’invitation ?', 'Le lien en attente de '+email+' ne pourra plus être utilisé.', [
    { text: 'Annuler', style: 'cancel' },
    { text: 'Révoquer', style: 'destructive', onPress: () => { void (async () => {
      const { error } = await requireSupabase().from('invitations').delete().eq('id', id).eq('tenant_id', tenantId!);
      if (error) Alert.alert('Révocation impossible', error.message); else refresh();
    })(); } },
  ]);
  if (!activeWorkspace) return <AppScreen><StatePanel icon="users" title="Aucun espace actif" message="Sélectionnez une entreprise pour gérer son équipe." /></AppScreen>;
  if (!allowed) return <AppScreen><StatePanel icon="lock" title="Accès non autorisé" message="La gestion des collaborateurs nécessite l’autorisation team.manage." /></AppScreen>;
  return <AppScreen refreshControl={<RefreshControl refreshing={query.isFetching} onRefresh={() => void refresh()} tintColor={colors.accentForeground} />}>
    <PageHeading eyebrow={activeWorkspace.name} title="Équipe & accès" subtitle="Consultez les membres, ajustez leurs rôles et révoquez les accès devenus inutiles." />
    <ActionButton label="Créer une invitation sécurisée" icon="user-plus" onPress={() => { void Linking.openURL('https://eloogo.app/app/'+encodeURIComponent(activeWorkspace.slug)+'/team').catch(() => Alert.alert('Ouverture impossible','Impossible d’ouvrir la gestion des invitations ElooGo.')); }} />
    {query.isLoading ? <LoadingPanel label="Chargement de l’équipe…" /> : null}
    {query.error ? <StatePanel icon="wifi-off" title="Équipe indisponible" message="Vérifiez votre connexion et réessayez." action={<ActionButton label="Réessayer" icon="refresh-cw" onPress={() => void refresh()} />} /> : null}
    {query.data ? <>
      <View style={styles.section}>
        <Text style={[styles.heading,{color:colors.foreground}]}>Membres actifs · {query.data.members.length}</Text>
        {query.data.members.map(member => {
          const isSelf = member.user_id === user?.id;
          const label = member.display_name?.trim() || (isSelf ? user?.email : null) || 'Membre '+member.user_id.slice(0,8);
          return <Surface key={member.id} style={styles.card}>
            <View style={styles.memberTop}>
              <View style={[styles.avatar,{backgroundColor:colors.secondary}]}><Feather name="user" size={18} color={colors.foreground} /></View>
              <View style={styles.copy}><Text style={[styles.name,{color:colors.foreground}]}>{isSelf ? 'Vous · '+label : label}</Text><Text style={[styles.meta,{color:colors.mutedForeground}]}>{roleLabel(member.role)} · {member.user_id.slice(0,8)}…</Text></View>
            </View>
            {member.role === 'owner' ? <Text style={[styles.meta,{color:colors.accentForeground}]}>Propriétaire de l’espace</Text> : <>
              <Text style={[styles.meta,{color:colors.mutedForeground}]}>Changer le rôle</Text>
              <View style={styles.roles}>{query.data.roles.map(role => <ActionButton key={role} label={roleLabel(role)} variant={member.role === role ? 'primary' : 'quiet'} onPress={() => void changeRole(member.id,role)} disabled={member.role === role} />)}</View>
              <ActionButton label="Retirer de l’espace" icon="user-minus" variant="quiet" onPress={() => removeMember(member.id,label)} />
            </>}
          </Surface>;
        })}
      </View>
      <View style={styles.section}>
        <Text style={[styles.heading,{color:colors.foreground}]}>Invitations en attente · {query.data.invitations.length}</Text>
        {query.data.invitations.length === 0 ? <Text style={[styles.meta,{color:colors.mutedForeground}]}>Aucune invitation en attente.</Text> : query.data.invitations.map(invite => {
          const expired = new Date(invite.expires_at).getTime() <= Date.now();
          return <Surface key={invite.id} style={styles.invite}>
            <View style={styles.copy}><Text style={[styles.name,{color:colors.foreground}]}>{invite.email}</Text><Text style={[styles.meta,{color:expired?colors.destructive:colors.mutedForeground}]}>{expired ? 'Invitation expirée' : 'Expire le '+new Date(invite.expires_at).toLocaleDateString('fr-FR')} · {roleLabel(invite.role)}</Text></View>
            <ActionButton label="Révoquer" variant="quiet" onPress={() => revokeInvite(invite.id,invite.email)} />
          </Surface>;
        })}
      </View>
    </> : null}
  </AppScreen>;
}
const styles=StyleSheet.create({section:{gap:10},heading:{fontFamily:'Inter_700Bold',fontSize:15},card:{gap:10,padding:13},memberTop:{flexDirection:'row',alignItems:'center',gap:10},avatar:{width:38,height:38,borderRadius:12,alignItems:'center',justifyContent:'center'},copy:{flex:1,minWidth:0,gap:3},name:{fontFamily:'Inter_600SemiBold',fontSize:13},meta:{fontFamily:'Inter_400Regular',fontSize:11,lineHeight:16},roles:{flexDirection:'row',flexWrap:'wrap',gap:7},invite:{flexDirection:'row',alignItems:'center',gap:10,padding:12}});

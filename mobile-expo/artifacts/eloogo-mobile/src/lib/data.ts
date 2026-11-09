import { requireSupabase } from './supabase';

export type Workspace = {
  id: string;
  name: string;
  sector: string;
  slug: string;
  status: string;
  currency: string;
  role: string;
  enabledModules: string[];
  permissions: string[];
};

export type ElooGoRecord = {
  id: string;
  kind: string;
  title: string;
  status: string | null;
  amount: number | null;
  starts_at: string | null;
  created_at: string | null;
};

export type ElooGoNotification = {
  id: string;
  title: string;
  body: string | null;
  event_key: string | null;
  action_url: string | null;
  created_at: string | null;
  read_at: string | null;
};

export type ElooGoConversation = {
  id: string;
  type: string | null;
  title: string | null;
  status: string | null;
  last_message_at: string | null;
  created_at: string | null;
};

export type ElooGoMessage = {
  id: string;
  sender_type: string | null;
  sender_id: string | null;
  body: string;
  created_at: string | null;
  edited_at: string | null;
  deleted_at: string | null;
};

export function hasPermission(workspace: Workspace, permission: string) {
  return (
    workspace.permissions.includes('*') ||
    workspace.permissions.includes(permission)
  );
}

export async function getWorkspaces(userId: string): Promise<Workspace[]> {
  const client = requireSupabase();
  const { data, error } = await client
    .from('tenant_members')
    .select(
      'tenant_id, role, created_at, tenants!inner(id, name, sector, slug, status, currency, enabled_modules)',
    )
    .eq('user_id', userId)
    .order('created_at');

  if (error) throw error;
  const memberships = (data ?? []).map((row: Record<string, any>) => {
    const joined = row.tenants;
    const tenant = Array.isArray(joined) ? joined[0] : joined;
    if (!tenant?.id) throw new Error('Un espace associé est introuvable.');
    return {
      id: String(tenant.id),
      name: String(tenant.name ?? 'Espace ElooGo'),
      sector: String(tenant.sector ?? 'other'),
      slug: String(tenant.slug ?? ''),
      status: String(tenant.status ?? 'unknown'),
      currency: String(tenant.currency ?? 'XOF'),
      role: String(row.role ?? 'member'),
      enabledModules: Array.isArray(tenant.enabled_modules)
        ? tenant.enabled_modules.map(String)
        : [],
      permissions: [] as string[],
    };
  });

  if (!memberships.length) return memberships;

  const sectors = [...new Set(memberships.map((item) => item.sector))];
  const roles = [...new Set(memberships.map((item) => item.role))];
  let permissionRows: Record<string, any>[] = [];

  try {
    const { data: rows, error: permissionError } = await client
      .from('role_permissions')
      .select('sector, role, permission')
      .in('sector', sectors)
      .in('role', roles);
    if (permissionError) throw permissionError;
    permissionRows = rows ?? [];
  } catch {
    // Non-owner navigation fails closed if the permission catalogue is unavailable.
  }

  return memberships.map((workspace) => ({
    ...workspace,
    permissions:
      workspace.role.toLowerCase() === 'owner'
        ? ['*']
        : permissionRows
            .filter(
              (row) =>
                row.sector === workspace.sector && row.role === workspace.role,
            )
            .map((row) => String(row.permission)),
  }));
}

export async function getRecords(tenantId: string): Promise<ElooGoRecord[]> {
  const { data, error } = await requireSupabase()
    .from('records')
    .select('id, kind, title, status, amount, starts_at, created_at, updated_at')
    .eq('tenant_id', tenantId)
    .order('updated_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as ElooGoRecord[];
}

export async function getRecord(tenantId: string, recordId: string) {
  const { data, error } = await requireSupabase()
    .from('records')
    .select('id, kind, title, status, amount, starts_at, created_at')
    .eq('tenant_id', tenantId)
    .eq('id', recordId)
    .maybeSingle();
  if (error) throw error;
  return data as ElooGoRecord | null;
}

export async function getNotifications(
  tenantId: string,
  userId: string,
): Promise<ElooGoNotification[]> {
  const { data, error } = await requireSupabase()
    .from('notifications')
    .select('id, title, body, event_key, action_url, created_at, read_at')
    .eq('tenant_id', tenantId)
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as ElooGoNotification[];
}

export async function markNotificationRead(
  notificationId: string,
  tenantId: string,
  userId: string,
) {
  const { error } = await requireSupabase()
    .from('notifications')
    .update({ read_at: new Date().toISOString() })
    .eq('id', notificationId)
    .eq('tenant_id', tenantId)
    .eq('user_id', userId);
  if (error) throw error;
}

export async function getConversations(
  tenantId: string,
): Promise<ElooGoConversation[]> {
  const { data, error } = await requireSupabase()
    .from('tenant_conversations')
    .select(
      'id, type, title, status, last_message_at, created_at',
    )
    .eq('tenant_id', tenantId)
    .order('last_message_at', { ascending: false })
    .limit(100);
  if (error) throw error;
  return (data ?? []) as ElooGoConversation[];
}

export async function getMessages(
  tenantId: string,
  conversationId: string,
): Promise<ElooGoMessage[]> {
  const { data, error } = await requireSupabase()
    .from('tenant_messages')
    .select('id, sender_type, sender_id, body, created_at, edited_at, deleted_at')
    .eq('tenant_id', tenantId)
    .eq('conversation_id', conversationId)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as ElooGoMessage[];
}


/**
 * Subscribe to authorized message changes for one conversation.
 * Realtime delivery is still subject to the table's Supabase RLS policies.
 */

/** Refresh the authorized conversation list when conversation metadata changes. */
export function subscribeToConversations(
  tenantId: string,
  onChange: () => void,
) {
  const client = requireSupabase();
  const channel = client
    .channel(`mobile-conversations:${tenantId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tenant_conversations',
        filter: `tenant_id=eq.${tenantId}`,
      },
      () => onChange(),
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export function subscribeToMessages(
  tenantId: string,
  conversationId: string,
  onChange: () => void,
) {
  const client = requireSupabase();
  const channel = client
    .channel(`mobile-messages:${tenantId}:${conversationId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'tenant_messages',
        filter: `tenant_id=eq.${tenantId}`,
      },
      (payload) => {
        const row = (payload.new ?? payload.old) as
          | { conversation_id?: string }
          | undefined;
        if (row?.conversation_id === conversationId) onChange();
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

/** Subscribe to the signed-in user's notifications in the active tenant. */
export function subscribeToNotifications(
  tenantId: string,
  userId: string,
  onChange: () => void,
) {
  const client = requireSupabase();
  const channel = client
    .channel(`mobile-notifications:${tenantId}:${userId}`)
    .on(
      'postgres_changes',
      {
        event: '*',
        schema: 'public',
        table: 'notifications',
        filter: `tenant_id=eq.${tenantId}`,
      },
      (payload) => {
        const row = (payload.new ?? payload.old) as
          | { user_id?: string | null }
          | undefined;
        if (row?.user_id === userId) onChange();
      },
    )
    .subscribe();

  return () => {
    void client.removeChannel(channel);
  };
}

export async function sendMessage(
  tenantId: string,
  conversationId: string,
  userId: string,
  body: string,
) {
  const { error } = await requireSupabase().from('tenant_messages').insert({
    conversation_id: conversationId,
    tenant_id: tenantId,
    sender_type: 'member',
    sender_id: userId,
    body,
  });
  if (error) throw error;
}

export function sectorLabel(sector: string) {
  const labels: Record<string, string> = {
    restaurant: 'Restaurant',
    restaurants: 'Restaurant',
    school: 'École',
    education: 'École',
    clinic: 'Clinique',
    health: 'Clinique',
    healthcare: 'Clinique',
    hotel: 'Hôtel',
    hospitality: 'Hôtel',
    construction: 'Construction',
    commerce: 'Commerce',
    retail: 'Commerce',
    shop: 'Commerce',
  };
  return labels[sector.toLowerCase()] ?? sector;
}

export function roleLabel(role: string) {
  const labels: Record<string, string> = {
    owner: 'Propriétaire',
    admin: 'Administrateur',
    administrator: 'Administrateur',
    manager: 'Gestionnaire',
    staff: 'Équipe',
    viewer: 'Consultation',
    teacher: 'Enseignant',
    doctor: 'Médecin',
    nurse: 'Infirmier',
    cashier: 'Caissier',
    seller: 'Vendeur',
  };
  return labels[role.toLowerCase()] ?? role;
}

export function moduleLabel(module: string) {
  return module
    .replace(/[_-]/g, ' ')
    .replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function formatDate(value: string | null) {
  if (!value) return 'Date non précisée';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Date non précisée';
  return new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'medium',
    timeStyle: 'short',
  }).format(date);
}

export function statusLabel(status: string | null) {
  if (!status) return 'Sans statut';
  const labels: Record<string, string> = {
    active: 'Actif',
    pending: 'En attente',
    suspended: 'Suspendu',
    open: 'Ouvert',
    closed: 'Clôturé',
    completed: 'Terminé',
    cancelled: 'Annulé',
    paid: 'Payé',
  };
  return labels[status.toLowerCase()] ?? status.replace(/[_-]/g, ' ');
}

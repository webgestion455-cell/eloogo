import 'package:supabase_flutter/supabase_flutter.dart';

import '../domain/workspace.dart';

class WorkspaceRepository {
  WorkspaceRepository(this._client);
  final SupabaseClient _client;

  Future<List<Workspace>> getMyWorkspaces() async {
    final user = _client.auth.currentUser;
    if (user == null) return const [];

    // This user filter supplements, but never replaces, server-side RLS.
    final rows = await _client
      .from('tenant_members')
      .select(
        'tenant_id, role, display_name, created_at, '
        'tenants!inner(id, name, sector, slug, status, currency, enabled_modules)',
      )
      .eq('user_id', user.id)
      .order('created_at');

    return rows
      .map((row) => Workspace.fromRow(Map<String, dynamic>.from(row)))
      .toList(growable: false);
  }
}

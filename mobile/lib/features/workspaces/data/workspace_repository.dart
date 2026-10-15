import 'package:supabase_flutter/supabase_flutter.dart';

import '../domain/workspace.dart';

class WorkspaceRepository {
  WorkspaceRepository(this._client);
  final SupabaseClient _client;

  Future<List<Workspace>> getMyWorkspaces() async {
    final user = _client.auth.currentUser;
    if (user == null) return const [];

    final rows = await _client
        .from('tenant_members')
        .select(
          'tenant_id, role, display_name, created_at, '
          'tenants!inner(id, name, sector, slug, status, currency, enabled_modules)',
        )
        .eq('user_id', user.id)
        .order('created_at');

    final workspaces = rows
        .map((row) => Workspace.fromRow(Map<String, dynamic>.from(row)))
        .toList(growable: false);
    if (workspaces.isEmpty) return workspaces;

    // These permissions only control which navigation items are shown.
    // Every data operation remains subject to the database's RLS policies.
    final sectors = workspaces.map((workspace) => workspace.sector).toSet().toList();
    final roles = workspaces.map((workspace) => workspace.role).toSet().toList();
    List<Map<String, dynamic>> permissionRows = const [];
    try {
      final result = await _client
          .from('role_permissions')
          .select('sector, role, permission')
          .inFilter('sector', sectors)
          .inFilter('role', roles);
      permissionRows = result.map((row) => Map<String, dynamic>.from(row)).toList();
    } catch (_) {
      // Fail closed for navigation if the permission catalogue is unavailable.
    }

    return workspaces.map((workspace) {
      final permissions = workspace.role.toLowerCase() == 'owner'
          ? const ['*']
          : permissionRows
              .where((row) =>
                  row['sector'] == workspace.sector && row['role'] == workspace.role)
              .map((row) => row['permission'].toString())
              .toList(growable: false);
      return Workspace(
        id: workspace.id,
        name: workspace.name,
        sector: workspace.sector,
        slug: workspace.slug,
        status: workspace.status,
        currency: workspace.currency,
        role: workspace.role,
        enabledModules: workspace.enabledModules,
        permissions: permissions,
      );
    }).toList(growable: false);
  }
}

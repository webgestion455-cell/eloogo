class Workspace {
  const Workspace({
    required this.id,
    required this.name,
    required this.sector,
    required this.slug,
    required this.status,
    required this.currency,
    required this.role,
    required this.enabledModules,
    required this.permissions,
  });

  final String id;
  final String name;
  final String sector;
  final String slug;
  final String status;
  final String currency;
  final String role;
  final List<String> enabledModules;
  final List<String> permissions;

  bool can(String permission) => permissions.contains('*') || permissions.contains(permission);

  factory Workspace.fromRow(Map<String, dynamic> row) {
    final rawTenant = row['tenants'];
    final Map<String, dynamic> tenant;
    if (rawTenant is Map<String, dynamic>) {
      tenant = rawTenant;
    } else if (rawTenant is List && rawTenant.isNotEmpty) {
      tenant = Map<String, dynamic>.from(rawTenant.first as Map);
    } else {
      throw const FormatException('Espace associé introuvable.');
    }
    final modules = tenant['enabled_modules'];
    return Workspace(
      id: '${tenant['id'] ?? row['tenant_id'] ?? ''}',
      name: '${tenant['name'] ?? 'Espace ElooGo'}',
      sector: '${tenant['sector'] ?? 'other'}',
      slug: '${tenant['slug'] ?? ''}',
      status: '${tenant['status'] ?? 'unknown'}',
      currency: '${tenant['currency'] ?? 'XOF'}',
      role: '${row['role'] ?? 'member'}',
      enabledModules: modules is List
        ? modules.map((v) => v.toString()).toList(growable: false)
        : const [],
      permissions: const [],
    );
  }
}

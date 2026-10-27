-- Allow authenticated tenant administrators to update their chat widget settings.
-- RLS remains the authorization boundary and restricts updates to settings.manage.
grant update (
  widget_enabled,
  welcome_message,
  accent_color,
  require_name,
  brand_logo_path,
  updated_at
) on table public.tenant_chat_settings to authenticated;

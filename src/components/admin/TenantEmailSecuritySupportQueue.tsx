import { TenantEmailSecurityWorkspace } from "@/components/admin/TenantEmailSecurityWorkspace";
export function TenantEmailSecuritySupportQueue({mode="support"}:{mode?:"support"|"security"}){return <TenantEmailSecurityWorkspace mode={mode}/>;}

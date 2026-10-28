import { supabase } from "@/lib/supabase";
export type Workspace={id:string;name:string;sector:string;status:string|null;role:string;enabled_modules:string[]|null;slug?:string|null};
export type AppNotification={id:string;title:string;body:string|null;created_at:string;read_at:string|null;action_url:string|null;event_key:string};
export async function getWorkspaces(userId:string):Promise<Workspace[]>{
 const {data,error}=await supabase.from("tenant_members").select("tenant_id,role,tenants(id,name,sector,status,enabled_modules,slug)").eq("user_id",userId).order("created_at",{ascending:true});
 if(error)throw error;
 return (data??[]).flatMap((row:any)=>{const t=Array.isArray(row.tenants)?row.tenants[0]:row.tenants;if(!t)return[];return[{id:t.id,name:t.name,sector:t.sector??"Entreprise",status:t.status??null,enabled_modules:t.enabled_modules??[],slug:t.slug??null,role:row.role??"member"}];});
}
export async function getNotifications(userId:string,limit=40):Promise<AppNotification[]>{
 const {data,error}=await supabase.from("notifications").select("id,title,body,created_at,read_at,action_url,event_key").eq("user_id",userId).order("created_at",{ascending:false}).limit(limit);
 if(error)throw error;return (data??[]) as AppNotification[];
}
export async function markNotificationRead(id:string,userId:string){const {error}=await supabase.from("notifications").update({read_at:new Date().toISOString()}).eq("id",id).eq("user_id",userId);if(error)throw error;}

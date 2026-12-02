import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
export const Route=createFileRoute("/marketplace/sell")({component:SellRedirect,head:()=>({meta:[{title:"Espace vendeur — ElooGo Marketplace"},{name:"robots",content:"noindex"}]})});
function SellRedirect(){
 useEffect(()=>{let active=true;void supabase.auth.getSession().then(({data})=>{if(!active)return;const target=data.session?"/marketplace/seller":"/auth?mode=signup&next=%2Fmarketplace%2Fseller";window.location.replace(target);}).catch(()=>{if(active)window.location.replace("/auth?mode=signup&next=%2Fmarketplace%2Fseller");});return()=>{active=false;};},[]);
 return <main className="flex min-h-[100svh] items-center justify-center bg-white px-5 text-center"><div><span className="mx-auto block h-9 w-9 animate-spin rounded-full border-2 border-zinc-200 border-t-zinc-800"/><p className="mt-5 text-sm font-semibold text-zinc-700">Préparation de votre espace vendeur…</p></div></main>;
}

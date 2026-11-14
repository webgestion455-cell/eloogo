import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { BookOpen, Clock3, FilePlus2, Pencil, Plus, Save, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { db } from "@/lib/db";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Reply = { id:string; title:string; body_html:string; active:boolean; sort_order:number };
type Article = { id:string; title:string; slug:string; category:string; summary:string; content:string; status:"draft"|"published"|"archived" };
type Policy = { id:boolean; timezone:string; workdays:number[]; workday_start:string; workday_end:string; holidays:string[] };
const anyDb = db as any;
const DAYS = [{n:1,label:"Lun"},{n:2,label:"Mar"},{n:3,label:"Mer"},{n:4,label:"Jeu"},{n:5,label:"Ven"},{n:6,label:"Sam"},{n:7,label:"Dim"}];
function cannedReplyText(html:string){return html.replace(/<br\s*\/?\s*>/gi,"\n").replace(/<\/p\s*>/gi,"\n\n").replace(/<[^>]*>/g,"").replace(/&nbsp;/gi," ").replace(/&amp;/gi,"&").replace(/&lt;/gi,"<").replace(/&gt;/gi,">").replace(/&quot;/gi,'"').replace(/&#39;/gi,"'").trim();}

export function SupportResources({isAdmin}:{isAdmin:boolean}) {
  const qc=useQueryClient();
  const [tab,setTab]=useState<"knowledge"|"replies"|"calendar">("knowledge");
  const [replyDraft,setReplyDraft]=useState<Reply|null>(null);
  const [articleDraft,setArticleDraft]=useState<Article|null>(null);
  const [articleSearch,setArticleSearch]=useState("");
  const [holidaysText,setHolidaysText]=useState("");
  const [saving,setSaving]=useState(false);
  const replies=useQuery({queryKey:["support-canned-replies"],queryFn:async()=>{
    const {data,error}=await anyDb.from("eloogo_support_canned_replies").select("id,title,body_html,active,sort_order").order("sort_order").order("title");
    if(error) throw error; return (data??[]) as Reply[];
  }});
  const articles=useQuery({queryKey:["support-knowledge-articles"],queryFn:async()=>{
    const {data,error}=await anyDb.from("eloogo_support_knowledge_articles").select("id,title,slug,category,summary,content,status").order("category").order("title");
    if(error) throw error; return (data??[]) as Article[];
  }});
  const policy=useQuery({queryKey:["support-sla-policy"],queryFn:async()=>{
    const {data,error}=await anyDb.from("eloogo_support_sla_policy").select("id,timezone,workdays,workday_start,workday_end,holidays").eq("id",true).single();
    if(error) throw error; return data as Policy;
  }});
  const visibleArticles=useMemo(()=>{const term=articleSearch.trim().toLocaleLowerCase();return(articles.data??[]).filter(a=>!term||[a.title,a.category,a.summary,a.content].some(value=>(value??"").toLocaleLowerCase().includes(term)));},[articles.data,articleSearch]);
  const categories=useMemo(()=>[...new Set(visibleArticles.map(a=>a.category))],[visibleArticles]);
  useEffect(()=>{if(policy.data)setHolidaysText((policy.data.holidays??[]).join("\n"));},[policy.data?.holidays]);
  async function actor(){const {data,error}=await supabase.auth.getUser();if(error||!data.user)throw new Error("Session expirée.");return data.user.id;}
  async function saveReply(event:React.FormEvent){
    event.preventDefault(); if(!isAdmin||!replyDraft||saving)return;
    const title=replyDraft.title.trim(), body=replyDraft.body_html.trim();
    if(title.length<2||!body){toast.error("Complétez le titre et le contenu.");return;}
    const bodyHtml=body.split(/\n{2,}/).map(part=>"<p>"+part.replace(/&/g,"&amp;").replace(/</g,"&lt;").replace(/>/g,"&gt;").replace(/\n/g,"<br>")+"</p>").join("");
    setSaving(true);try{const user=await actor();const payload={title,body_html:bodyHtml,active:replyDraft.active,sort_order:replyDraft.sort_order,updated_by:user,updated_at:new Date().toISOString()};
      const {error}=replyDraft.id?await anyDb.from("eloogo_support_canned_replies").update(payload).eq("id",replyDraft.id):await anyDb.from("eloogo_support_canned_replies").insert({...payload,created_by:user});
      if(error)throw error;toast.success("Réponse prédéfinie enregistrée.");setReplyDraft(null);await qc.invalidateQueries({queryKey:["support-canned-replies"]});
    }catch(e){toast.error(e instanceof Error?e.message:"Enregistrement impossible.");}finally{setSaving(false);}
  }
  async function deleteReply(id:string){if(!isAdmin||!confirm("Supprimer cette réponse prédéfinie ?"))return;const {error}=await anyDb.from("eloogo_support_canned_replies").delete().eq("id",id);if(error)toast.error("Suppression impossible.");else{toast.success("Réponse supprimée.");await qc.invalidateQueries({queryKey:["support-canned-replies"]});}}
  async function saveArticle(event:React.FormEvent){
    event.preventDefault();if(!isAdmin||!articleDraft||saving)return;
    const title=articleDraft.title.trim(),slug=articleDraft.slug.trim().toLowerCase(),content=articleDraft.content.trim();
    if(title.length<3||!content||! /^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)){toast.error("Vérifiez le titre, le slug et le contenu.");return;}
    setSaving(true);try{const user=await actor();const payload={title,slug,category:articleDraft.category.trim()||"Général",summary:articleDraft.summary.trim(),content,status:articleDraft.status,updated_by:user,updated_at:new Date().toISOString()};
      const {error}=articleDraft.id?await anyDb.from("eloogo_support_knowledge_articles").update(payload).eq("id",articleDraft.id):await anyDb.from("eloogo_support_knowledge_articles").insert({...payload,created_by:user});
      if(error)throw error;toast.success("Article enregistré.");setArticleDraft(null);await qc.invalidateQueries({queryKey:["support-knowledge-articles"]});
    }catch(e){toast.error(e instanceof Error?e.message:"Enregistrement impossible.");}finally{setSaving(false);}
  }
  async function deleteArticle(id:string){if(!isAdmin||!confirm("Supprimer définitivement cet article ?"))return;const {error}=await anyDb.from("eloogo_support_knowledge_articles").delete().eq("id",id);if(error)toast.error("Suppression impossible.");else{toast.success("Article supprimé.");await qc.invalidateQueries({queryKey:["support-knowledge-articles"]});}}
  async function savePolicy(event:React.FormEvent){
    event.preventDefault();if(!isAdmin||!policy.data||saving)return;
    const dates=holidaysText.split(/[\n,;]/).map(x=>x.trim()).filter(Boolean);
    if(dates.some(x=>!/^\d{4}-\d{2}-\d{2}$/.test(x))){toast.error("Les jours fériés doivent être au format AAAA-MM-JJ.");return;}
    if(!policy.data.workdays.length){toast.error("Sélectionnez au moins un jour ouvré.");return;}
    setSaving(true);try{const user=await actor();const {error}=await anyDb.from("eloogo_support_sla_policy").update({...policy.data,holidays:dates,updated_by:user,updated_at:new Date().toISOString()}).eq("id",true);if(error)throw error;toast.success("Calendrier SLA enregistré.");await qc.invalidateQueries({queryKey:["support-sla-policy"]});await qc.invalidateQueries({queryKey:["support-operations-cases"]});}
    catch(e){toast.error(e instanceof Error?e.message:"Calendrier invalide ou non enregistré.");}finally{setSaving(false);}
  }
  return <div className="min-w-0">
    <nav className="flex max-w-full gap-1 overflow-x-auto border-b" aria-label="Ressources du support">
      {([{id:"knowledge",label:"Base de connaissances",icon:BookOpen},{id:"replies",label:"Réponses prédéfinies",icon:FilePlus2},{id:"calendar",label:"Calendrier SLA",icon:Clock3}] as const).map(item=><button key={item.id} type="button" onClick={()=>setTab(item.id)} className={"inline-flex shrink-0 items-center gap-2 border-b-2 px-3 py-3 text-sm "+(tab===item.id?"border-primary font-semibold text-primary":"border-transparent text-muted-foreground hover:text-foreground")}><item.icon className="h-4 w-4"/>{item.label}</button>)}
    </nav>
    {tab==="knowledge"&&<section className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Documentation interne</h3><p className="text-sm text-muted-foreground">Procédures, diagnostics et consignes accessibles à l’équipe support.</p></div>{isAdmin&&<Button size="sm" onClick={()=>setArticleDraft({id:"",title:"",slug:"",category:"Général",summary:"",content:"",status:"draft"})}><Plus className="mr-2 h-4 w-4"/>Nouvel article</Button>}</div>
      <div className="mt-4 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center"><Input value={articleSearch} onChange={e=>setArticleSearch(e.target.value)} placeholder="Rechercher une procédure, un module ou un sujet…" aria-label="Rechercher dans la base de connaissances"/><p className="text-xs text-muted-foreground sm:text-right">{visibleArticles.length} article(s)</p></div>
      {articleDraft&&isAdmin&&<form onSubmit={saveArticle} className="my-5 grid gap-3 border-y py-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Titre<Input value={articleDraft.title} onChange={e=>setArticleDraft({...articleDraft,title:e.target.value,slug:articleDraft.slug||e.target.value.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g,"").replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"")})} maxLength={180} required/></label>
        <label className="grid gap-1 text-sm">Slug unique<Input value={articleDraft.slug} onChange={e=>setArticleDraft({...articleDraft,slug:e.target.value})} maxLength={180} required/></label>
        <label className="grid gap-1 text-sm">Catégorie<Input value={articleDraft.category} onChange={e=>setArticleDraft({...articleDraft,category:e.target.value})} maxLength={80}/></label>
        <label className="grid gap-1 text-sm">Publication<select className="h-10 rounded-md border bg-background px-3" value={articleDraft.status} onChange={e=>setArticleDraft({...articleDraft,status:e.target.value as Article["status"]})}><option value="draft">Brouillon</option><option value="published">Publié pour l’équipe</option><option value="archived">Archivé</option></select></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Résumé<Input value={articleDraft.summary} onChange={e=>setArticleDraft({...articleDraft,summary:e.target.value})} maxLength={500}/></label>
        <label className="grid gap-1 text-sm sm:col-span-2">Contenu (texte et Markdown)<textarea className="min-h-56 w-full resize-y rounded-md border bg-background p-3 text-sm leading-6" value={articleDraft.content} onChange={e=>setArticleDraft({...articleDraft,content:e.target.value})} maxLength={30000} required/></label>
        <div className="flex flex-wrap justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={()=>setArticleDraft(null)}><X className="mr-2 h-4 w-4"/>Annuler</Button><Button disabled={saving}><Save className="mr-2 h-4 w-4"/>Enregistrer</Button></div>
      </form>}
      {articles.isError&&<p role="alert" className="py-4 text-sm text-destructive">Impossible de charger la base de connaissances. Vérifiez les accès support.</p>}
      {articles.isLoading&&<p className="py-6 text-sm text-muted-foreground">Chargement des articles…</p>}
      {categories.map(category=><div key={category} className="mt-5"><h4 className="border-b pb-2 text-xs font-semibold uppercase tracking-wider text-muted-foreground">{category}</h4>{visibleArticles.filter(a=>a.category===category).map(article=><article key={article.id} className="border-b py-4"><div className="flex flex-wrap items-start justify-between gap-3"><div className="min-w-0 flex-1"><div className="flex flex-wrap items-center gap-2"><h5 className="font-semibold">{article.title}</h5><span className="text-[11px] text-muted-foreground">{article.status==="published"?"Publié":article.status==="draft"?"Brouillon":"Archivé"}</span></div>{article.summary&&<p className="mt-1 text-sm text-muted-foreground">{article.summary}</p>}<details className="mt-2"><summary className="cursor-pointer text-sm font-medium text-primary">Consulter l’article</summary><div className="mt-3 rounded-xl bg-muted/30 p-4 text-sm leading-6 text-foreground">{article.content.split("\n").map((line,index)=>{const value=line.trim();if(!value)return <div key={index} className="h-2"/>;if(value.startsWith("# "))return <h3 key={index} className="mb-2 mt-3 text-base font-semibold">{value.slice(2)}</h3>;if(value.startsWith("## "))return <h4 key={index} className="mb-1 mt-3 text-sm font-semibold">{value.slice(3)}</h4>;if(value.startsWith("- "))return <p key={index} className="pl-3">• {value.slice(2).replace(/\*\*(.*?)\*\*/g,"$1")}</p>;if(/^\d+\.\s/.test(value))return <p key={index} className="pl-3">{value}</p>;return <p key={index}>{value.replace(/\*\*(.*?)\*\*/g,"$1")}</p>;})}</div></details></div>{isAdmin&&<div className="flex shrink-0 gap-1"><Button type="button" variant="ghost" size="icon" aria-label="Modifier l’article" onClick={()=>setArticleDraft(article)}><Pencil className="h-4 w-4"/></Button><Button type="button" variant="ghost" size="icon" aria-label="Supprimer l’article" onClick={()=>void deleteArticle(article.id)}><Trash2 className="h-4 w-4"/></Button></div>}</div></article>)}</div>)}
      {!articles.isLoading&&!articles.isError&&!visibleArticles.length&&<p className="py-10 text-center text-sm text-muted-foreground">{articleSearch.trim()?"Aucun article ne correspond à cette recherche.":"La base de connaissances est encore vide."}</p>}
    </section>}
    {tab==="replies"&&<section className="py-4">
      <div className="flex flex-wrap items-center justify-between gap-3"><div><h3 className="font-semibold">Réponses prêtes à insérer</h3><p className="text-sm text-muted-foreground">Elles apparaissent directement dans le rédacteur des conversations.</p></div>{isAdmin&&<Button size="sm" onClick={()=>setReplyDraft({id:"",title:"",body_html:"Bonjour,\n\nNous avons bien reçu votre demande et notre équipe revient vers vous dès que possible.\n\nCordialement,\nL’équipe ElooGo",active:true,sort_order:100})}><Plus className="mr-2 h-4 w-4"/>Nouvelle réponse</Button>}</div>
      {replyDraft&&isAdmin&&<form onSubmit={saveReply} className="my-5 grid gap-3 border-y py-4 sm:grid-cols-2"><label className="grid gap-1 text-sm">Titre<Input value={replyDraft.title} onChange={e=>setReplyDraft({...replyDraft,title:e.target.value})} maxLength={120} required/></label><label className="flex items-center gap-2 pt-6 text-sm"><input type="checkbox" checked={replyDraft.active} onChange={e=>setReplyDraft({...replyDraft,active:e.target.checked})}/>Disponible dans le rédacteur</label><label className="grid gap-1 text-sm sm:col-span-2">Texte de réponse<textarea className="min-h-40 w-full rounded-md border bg-background p-3 font-mono text-xs" value={replyDraft.body_html} onChange={e=>setReplyDraft({...replyDraft,body_html:e.target.value})} maxLength={18000} required/><span className="text-xs text-muted-foreground">Le texte est inséré dans le rédacteur avec une mise en forme propre. Les liens peuvent être ajoutés ensuite dans le message.</span></label><div className="flex flex-wrap justify-end gap-2 sm:col-span-2"><Button type="button" variant="outline" onClick={()=>setReplyDraft(null)}>Annuler</Button><Button disabled={saving}><Save className="mr-2 h-4 w-4"/>Enregistrer</Button></div></form>}
      {replies.isError&&<p role="alert" className="py-4 text-sm text-destructive">Impossible de charger les réponses prédéfinies.</p>}
      {(replies.data??[]).map(reply=><article key={reply.id} className="flex flex-wrap items-center justify-between gap-3 border-b py-4"><div className="min-w-0 flex-1"><p className="font-semibold">{reply.title}</p><p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{reply.body_html.replace(/<[^>]*>/g," ").replace(/\s+/g," ").trim()}</p><p className="mt-1 text-[11px] text-muted-foreground">{reply.active?"Disponible":"Désactivée"}</p></div>{isAdmin&&<div className="flex gap-1"><Button type="button" variant="ghost" size="icon" aria-label="Modifier la réponse" onClick={()=>setReplyDraft({...reply,body_html:cannedReplyText(reply.body_html)})}><Pencil className="h-4 w-4"/></Button><Button type="button" variant="ghost" size="icon" aria-label="Supprimer la réponse" onClick={()=>void deleteReply(reply.id)}><Trash2 className="h-4 w-4"/></Button></div>}</article>)}
      {!replies.isLoading&&!replies.isError&&!(replies.data??[]).length&&<p className="py-10 text-center text-sm text-muted-foreground">Aucune réponse prédéfinie configurée.</p>}
    </section>}
    {tab==="calendar"&&<section className="py-4">
      <div><h3 className="font-semibold">Horaires de prise en charge</h3><p className="text-sm text-muted-foreground">Les délais SLA sont décomptés uniquement pendant les horaires ouvrés et ignorent les jours fériés définis.</p></div>
      {policy.isError&&<p role="alert" className="mt-4 text-sm text-destructive">Impossible de charger le calendrier SLA.</p>}
      {policy.data&&<form onSubmit={savePolicy} className="mt-4 grid gap-4 sm:grid-cols-2">
        <label className="grid gap-1 text-sm">Fuseau horaire IANA<Input value={policy.data.timezone} disabled={!isAdmin} onChange={e=>policy.data&&qc.setQueryData(["support-sla-policy"],{...policy.data,timezone:e.target.value})} placeholder="Africa/Porto-Novo"/></label>
        <div className="grid grid-cols-2 gap-3"><label className="grid gap-1 text-sm">Début<Input type="time" value={policy.data.workday_start.slice(0,5)} disabled={!isAdmin} onChange={e=>policy.data&&qc.setQueryData(["support-sla-policy"],{...policy.data,workday_start:e.target.value})}/></label><label className="grid gap-1 text-sm">Fin<Input type="time" value={policy.data.workday_end.slice(0,5)} disabled={!isAdmin} onChange={e=>policy.data&&qc.setQueryData(["support-sla-policy"],{...policy.data,workday_end:e.target.value})}/></label></div>
        <fieldset className="sm:col-span-2"><legend className="mb-2 text-sm font-medium">Jours ouvrés</legend><div className="flex flex-wrap gap-4">{DAYS.map(day=><label key={day.n} className="flex items-center gap-2 text-sm"><input type="checkbox" checked={policy.data!.workdays.includes(day.n)} disabled={!isAdmin} onChange={e=>policy.data&&qc.setQueryData(["support-sla-policy"],{...policy.data,workdays:e.target.checked?[...policy.data.workdays,day.n].sort() : policy.data.workdays.filter(n=>n!==day.n)})}/>{day.label}</label>)}</div></fieldset>
        <label className="grid gap-1 text-sm sm:col-span-2">Jours fériés (une date AAAA-MM-JJ par ligne)<textarea className="min-h-28 rounded-md border bg-background p-3 font-mono text-sm" value={holidaysText} disabled={!isAdmin} onChange={e=>setHolidaysText(e.target.value)} placeholder="2026-12-25&#10;2027-01-01"/></label>
        <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3 sm:col-span-2"><p className="text-xs text-muted-foreground">Valeurs initiales : Africa/Porto-Novo, lundi–vendredi, 08:00–17:00.</p>{isAdmin&&<Button disabled={saving}><Save className="mr-2 h-4 w-4"/>Enregistrer le calendrier</Button>}</div>
      </form>}
    </section>}
  </div>;
}

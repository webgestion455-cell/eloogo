import { useEffect, useRef, useState, type ReactNode } from "react";
import { useQuery } from "@tanstack/react-query";
import { db } from "@/lib/db";
import { Bold, Italic, Link2, List, ListOrdered, Underline, Minus, SquarePlus, X, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

type Props = { onChange: (html: string) => void; resetKey: number; disabled?: boolean };
type FormatCommand = "bold" | "italic" | "underline" | "createLink" | "insertUnorderedList" | "insertOrderedList";
type EditorDialog = "link" | "button" | null;
const BUTTON_COLORS = [
  { name: "Violet", value: "#6D4AFF" },
  { name: "Bleu", value: "#2563EB" },
  { name: "Bleu pétrole", value: "#0F766E" },
  { name: "Vert", value: "#15803D" },
  { name: "Orange", value: "#EA580C" },
  { name: "Rouge", value: "#DC2626" },
  { name: "Rose", value: "#DB2777" },
  { name: "Noir", value: "#202124" },
];

export function SupportRichComposer({ onChange, resetKey, disabled = false }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const savedRange = useRef<Range | null>(null);
  const [activeFormats, setActiveFormats] = useState<Set<string>>(() => new Set());
  const [dialog, setDialog] = useState<EditorDialog>(null);
  const [linkText, setLinkText] = useState("");
  const [linkUrl, setLinkUrl] = useState("");
  const [buttonText, setButtonText] = useState("En savoir plus");
  const [buttonUrl, setButtonUrl] = useState("");
  const [buttonColor, setButtonColor] = useState("#6D4AFF");
  const [selectedReply, setSelectedReply] = useState("");
  const cannedReplies = useQuery({
    queryKey: ["support-canned-replies"],
    queryFn: async () => {
      const { data, error } = await (db as any).from("eloogo_support_canned_replies")
        .select("id,title,body_html").eq("active", true).order("sort_order").order("title");
      if (error) throw error;
      return (data ?? []) as { id: string; title: string; body_html: string }[];
    },
    staleTime: 60_000,
  });

  function saveSelection() {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (editor && selection?.rangeCount && selection.anchorNode && editor.contains(selection.anchorNode)) {
      savedRange.current = selection.getRangeAt(0).cloneRange();
      return;
    }
    savedRange.current = null;
  }

  function restoreSelection() {
    const editor = editorRef.current;
    if (!editor) return;
    editor.focus();
    const selection = window.getSelection();
    if (selection && savedRange.current) {
      selection.removeAllRanges();
      selection.addRange(savedRange.current);
    }
  }

  function syncActiveFormats() {
    const editor = editorRef.current;
    const selection = window.getSelection();
    if (!editor || !selection?.anchorNode || !editor.contains(selection.anchorNode)) return;
    const active = new Set<string>();
    for (const command of ["bold", "italic", "underline", "createLink", "insertUnorderedList", "insertOrderedList"]) {
      try { if (document.queryCommandState(command)) active.add(command); } catch { /* Browser support varies. */ }
    }
    setActiveFormats(active);
  }

  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = "";
    setActiveFormats(new Set());
    savedRange.current = null;
  }, [resetKey]);

  useEffect(() => {
    const onSelectionChange = () => syncActiveFormats();
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  function sanitizeTemplate(html: string) {
    return html
      .replace(/<(script|style|iframe|object|embed|form|svg|math)[^>]*>[\s\S]*?<\/\1\s*>/gi, "")
      .replace(/<(script|style|iframe|object|embed|form|svg|math)\b[^>]*\/?\s*>/gi, "")
      .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, "")
      .replace(/\s+(href|src)\s*=\s*(['"])\s*javascript:[\s\S]*?\2/gi, "");
  }

  function insertHtml(html: string) {
    const editor = editorRef.current;
    if (!editor || disabled) return;
    restoreSelection();
    document.execCommand("insertHTML", false, html);
    onChange(editor.innerHTML);
    saveSelection();
    syncActiveFormats();
  }

  function command(name: FormatCommand) {
    if (!editorRef.current || disabled) return;
    if (name === "createLink") {
      saveSelection();
      const selected = window.getSelection()?.toString().trim() || "";
      setLinkText(selected);
      setLinkUrl("");
      setDialog("link");
      return;
    }
    restoreSelection();
    document.execCommand(name, false);
    onChange(editorRef.current.innerHTML);
    saveSelection();
    syncActiveFormats();
  }

  function validUrl(value: string) {
    try { const parsed = new URL(value.trim()); return parsed.protocol === "https:" && Boolean(parsed.hostname); }
    catch { return false; }
  }

  function addLink() {
    const url = linkUrl.trim();
    if (!validUrl(url)) return;
    restoreSelection();
    if (window.getSelection()?.toString().trim()) {
      document.execCommand("createLink", false, url);
    } else {
      const safeText = (linkText.trim() || url).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
      insertHtml('<a href="' + url + '" target="_blank" rel="noopener noreferrer">' + safeText + '</a>');
    }
    const editor = editorRef.current;
    if (editor) onChange(editor.innerHTML);
    saveSelection();
    setDialog(null);
  }

  function addDivider() {
    saveSelection();
    insertHtml('<hr style="border:0;border-top:1px solid #d1d5db;height:1px;margin:20px 0" role="separator"><p><br></p>');
  }

  function addButton() {
    const label = buttonText.trim();
    const href = buttonUrl.trim();
    if (!label || !validUrl(href)) return;
    const safeLabel = label.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
    insertHtml('<p style="margin:18px 0"><a href="' + href + '" target="_blank" rel="noopener noreferrer" style="display:inline-block;background-color:' + buttonColor + ';color:#ffffff;text-decoration:none;font-family:Arial,sans-serif;font-size:14px;font-weight:600;line-height:20px;padding:12px 20px;border-radius:8px">' + safeLabel + '</a></p><p><br></p>');
    setDialog(null);
  }

  function toolbarButton(name: FormatCommand, label: string, icon: ReactNode) {
    const active = activeFormats.has(name);
    return <Button type="button" variant="ghost" size="icon"
      className={"h-8 w-8 shrink-0 transition-colors " + (active ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/30 hover:bg-primary/15" : "text-muted-foreground")}
      aria-label={label} aria-pressed={active} title={label} disabled={disabled}
      onMouseDown={(event) => { event.preventDefault(); saveSelection(); }} onClick={() => command(name)}>
      {icon}
    </Button>;
  }

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border bg-background focus-within:ring-2 focus-within:ring-ring/30">
      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 p-1.5" role="toolbar" aria-label="Mise en forme du message">
        {cannedReplies.data?.length ? <select aria-label="Insérer une réponse prédéfinie" value={selectedReply} disabled={disabled} onChange={event => { const reply=cannedReplies.data?.find(item=>item.id===event.target.value); if(reply) insertHtml(sanitizeTemplate(reply.body_html)); setSelectedReply(""); }} className="h-8 max-w-[190px] min-w-0 rounded-md border bg-background px-2 text-xs text-foreground"><option value="">Réponses prédéfinies</option>{cannedReplies.data.map(reply=><option key={reply.id} value={reply.id}>{reply.title}</option>)}</select> : null}
        {toolbarButton("bold", "Gras", <Bold className="h-4 w-4" />)}
        {toolbarButton("italic", "Italique", <Italic className="h-4 w-4" />)}
        {toolbarButton("underline", "Souligné", <Underline className="h-4 w-4" />)}
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        {toolbarButton("createLink", "Ajouter un lien", <Link2 className="h-4 w-4" />)}
        {toolbarButton("insertUnorderedList", "Liste à puces", <List className="h-4 w-4" />)}
        {toolbarButton("insertOrderedList", "Liste numérotée", <ListOrdered className="h-4 w-4" />)}
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Insérer une séparation horizontale" title="Séparation horizontale" disabled={disabled} onMouseDown={(event) => { event.preventDefault(); saveSelection(); }} onClick={addDivider}><Minus className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Insérer un bouton personnalisé" title="Ajouter un bouton personnalisé" disabled={disabled} onMouseDown={(event) => { event.preventDefault(); saveSelection(); }} onClick={() => { setButtonText("En savoir plus"); setButtonUrl(""); setButtonColor("#6D4AFF"); setDialog("button"); }}><SquarePlus className="h-4 w-4" /></Button>
      </div>
      <div ref={editorRef} contentEditable={!disabled} suppressContentEditableWarning role="textbox"
        aria-label="Message à envoyer" aria-multiline="true" data-placeholder="Écrivez votre réponse…"
        onInput={(event) => { onChange(event.currentTarget.innerHTML); syncActiveFormats(); }}
        onKeyUp={() => { saveSelection(); syncActiveFormats(); }} onMouseUp={() => { saveSelection(); syncActiveFormats(); }}
        onBlur={saveSelection}
        style={{ fontFamily: 'Georgia, "Times New Roman", serif', overflowWrap: "anywhere" }}
        className="min-h-24 max-h-56 w-full overflow-y-auto px-3 py-3 text-sm leading-relaxed outline-none empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] sm:min-h-28 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc [&_img]:max-w-full" />
      <div className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">Réponses prédéfinies · mise en forme · liens sécurisés · séparateurs · boutons personnalisables</div>

      {dialog && <div className="fixed inset-0 z-[300] flex items-center justify-center bg-black/45 p-4" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) setDialog(null); }}>
        <section role="dialog" aria-modal="true" aria-labelledby="composer-dialog-title" className="my-auto max-h-[min(92dvh,820px)] w-full max-w-lg overflow-y-auto overscroll-contain rounded-2xl border bg-background p-4 shadow-2xl sm:p-6">
          <div className="mb-4 flex items-center justify-between gap-3"><div><h3 id="composer-dialog-title" className="font-semibold">{dialog === "link" ? "Ajouter un lien" : "Créer un bouton"}</h3><p className="mt-1 text-xs text-muted-foreground">{dialog === "link" ? "Le lien s’ouvrira de façon sécurisée." : "Personnalisez le texte, le lien et la couleur du bouton."}</p></div><Button type="button" size="icon" variant="ghost" onClick={() => setDialog(null)} aria-label="Fermer"><X className="h-4 w-4"/></Button></div>
          {dialog === "link" ? <div className="space-y-3">
            <label className="grid gap-1.5 text-sm font-medium">Texte du lien<Input value={linkText} onChange={(event) => setLinkText(event.target.value)} placeholder="Texte à afficher" maxLength={160}/></label>
            <label className="grid gap-1.5 text-sm font-medium">Adresse du lien<Input type="url" value={linkUrl} onChange={(event) => setLinkUrl(event.target.value)} placeholder="https://exemple.com" required/></label>
            {linkUrl && !validUrl(linkUrl) && <p className="text-xs text-destructive">Saisissez une adresse commençant par https://</p>}
            <div className="flex flex-wrap justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button type="button" disabled={!validUrl(linkUrl)} onClick={addLink}>Insérer le lien</Button></div>
          </div> : <div className="space-y-4">
            <label className="grid gap-1.5 text-sm font-medium">Texte du bouton<Input value={buttonText} onChange={(event) => setButtonText(event.target.value)} placeholder="Ex. Découvrir notre offre" maxLength={80} required/></label>
            <label className="grid gap-1.5 text-sm font-medium">Adresse du lien<Input type="url" value={buttonUrl} onChange={(event) => setButtonUrl(event.target.value)} placeholder="https://exemple.com" required/></label>
            {buttonUrl && !validUrl(buttonUrl) && <p className="text-xs text-destructive">Saisissez une adresse commençant par https://</p>}
            <div><p className="mb-2 text-sm font-medium">Choisir une couleur</p><div className="grid grid-cols-4 gap-2">{BUTTON_COLORS.map((color) => <button key={color.value} type="button" onClick={() => setButtonColor(color.value)} className={"flex min-w-0 items-center gap-2 rounded-lg border p-2 text-xs transition " + (buttonColor === color.value ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted")} aria-pressed={buttonColor === color.value}><span className="h-5 w-5 shrink-0 rounded-full border" style={{ backgroundColor: color.value }}/><span className="truncate">{color.name}</span></button>)}</div></div>
            <label className="flex items-center gap-3 rounded-lg border p-3 text-sm font-medium">Autre couleur <input type="color" value={buttonColor} onChange={(event) => setButtonColor(event.target.value)} className="ml-auto h-9 w-12 cursor-pointer rounded border-0 bg-transparent p-0" aria-label="Choisir une couleur personnalisée"/></label>
            <div className="rounded-xl border bg-muted/20 p-3"><p className="mb-2 text-xs text-muted-foreground">Aperçu</p><span className="inline-flex rounded-lg px-4 py-2 text-sm font-semibold text-white" style={{ backgroundColor: buttonColor }}>{buttonText || "Votre bouton"}</span></div>
            <div className="flex flex-wrap justify-end gap-2 border-t pt-3"><Button type="button" variant="outline" onClick={() => setDialog(null)}>Annuler</Button><Button type="button" disabled={!buttonText.trim() || !validUrl(buttonUrl)} onClick={addButton}><Check className="mr-2 h-4 w-4"/>Insérer le bouton</Button></div>
          </div>}
        </section>
      </div>}
    </div>
  );
}

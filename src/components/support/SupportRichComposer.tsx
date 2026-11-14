import { useEffect, useRef, useState, type ReactNode } from "react";
import { Bold, Italic, Link2, List, ListOrdered, Underline, Minus, SquarePlus } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { onChange: (html: string) => void; resetKey: number; disabled?: boolean };
type FormatCommand = "bold" | "italic" | "underline" | "createLink" | "insertUnorderedList" | "insertOrderedList";

export function SupportRichComposer({ onChange, resetKey, disabled = false }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  const [activeFormats, setActiveFormats] = useState<Set<string>>(() => new Set());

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
  }, [resetKey]);

  useEffect(() => {
    const onSelectionChange = () => syncActiveFormats();
    document.addEventListener("selectionchange", onSelectionChange);
    return () => document.removeEventListener("selectionchange", onSelectionChange);
  }, []);

  function insertHtml(html: string) {
    const editor = editorRef.current;
    if (!editor || disabled) return;
    editor.focus();
    document.execCommand("insertHTML", false, html);
    onChange(editor.innerHTML);
    syncActiveFormats();
  }

  function command(name: FormatCommand, value?: string) {
    if (!editorRef.current || disabled) return;
    editorRef.current.focus();
    if (name === "createLink") {
      const href = window.prompt("Adresse du lien (https://…)")?.trim();
      if (!href) return;
      if (!/^https:\/\//i.test(href)) {
        window.alert("Utilisez une adresse sécurisée commençant par https://");
        return;
      }
      document.execCommand(name, false, href);
    } else {
      document.execCommand(name, false, value);
    }
    onChange(editorRef.current.innerHTML);
    syncActiveFormats();
  }

  function addDivider() {
    insertHtml('<div style="margin:20px 0;border:0;border-top:1px solid #d1d5db;height:1px" role="separator"></div><p><br></p>');
  }

  function addButton() {
    const label = window.prompt("Texte du bouton", "En savoir plus")?.trim();
    if (!label) return;
    const href = window.prompt("Lien du bouton (https://…)")?.trim();
    if (!href) return;
    if (!/^https:\/\//i.test(href)) {
      window.alert("Utilisez une adresse sécurisée commençant par https://");
      return;
    }
    const color = window.prompt("Couleur du bouton (code hexadécimal)", "#6D4AFF")?.trim() || "#6D4AFF";
    if (!/^#[0-9a-f]{6}$/i.test(color)) {
      window.alert("Saisissez une couleur hexadécimale valide, par exemple #6D4AFF.");
      return;
    }
    const safeLabel = label.replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char] || char));
    insertHtml('<p style="margin:18px 0"><a href="' + href + '" style="display:inline-block;background-color:' + color + ';color:#ffffff;text-decoration:none;font-family:Arial,sans-serif;font-size:14px;font-weight:600;line-height:20px;padding:12px 20px;border-radius:8px">' + safeLabel + '</a></p><p><br></p>');
  }

  function toolbarButton(name: FormatCommand, label: string, icon: ReactNode) {
    const active = activeFormats.has(name);
    return (
      <Button type="button" variant="ghost" size="icon"
        className={"h-8 w-8 shrink-0 transition-colors " + (active ? "bg-primary/10 text-primary ring-1 ring-inset ring-primary/30 hover:bg-primary/15" : "text-muted-foreground")}
        aria-label={label} aria-pressed={active} title={label} disabled={disabled}
        onMouseDown={(event) => event.preventDefault()} onClick={() => command(name)}>
        {icon}
      </Button>
    );
  }

  return (
    <div className="w-full min-w-0 overflow-hidden rounded-xl border bg-background focus-within:ring-2 focus-within:ring-ring/30">
      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 p-1.5" role="toolbar" aria-label="Mise en forme du message">
        {toolbarButton("bold", "Gras", <Bold className="h-4 w-4" />)}
        {toolbarButton("italic", "Italique", <Italic className="h-4 w-4" />)}
        {toolbarButton("underline", "Souligné", <Underline className="h-4 w-4" />)}
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        {toolbarButton("createLink", "Ajouter un lien", <Link2 className="h-4 w-4" />)}
        {toolbarButton("insertUnorderedList", "Liste à puces", <List className="h-4 w-4" />)}
        {toolbarButton("insertOrderedList", "Liste numérotée", <ListOrdered className="h-4 w-4" />)}
        <span className="mx-1 h-5 w-px shrink-0 bg-border" />
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Insérer une séparation horizontale" title="Séparation horizontale" disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={addDivider}><Minus className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8 shrink-0 text-muted-foreground" aria-label="Insérer un bouton avec couleur personnalisée" title="Ajouter un bouton personnalisé" disabled={disabled} onMouseDown={(event) => event.preventDefault()} onClick={addButton}><SquarePlus className="h-4 w-4" /></Button>
      </div>
      <div ref={editorRef} contentEditable={!disabled} suppressContentEditableWarning role="textbox"
        aria-label="Message à envoyer" aria-multiline="true" data-placeholder="Écrivez votre réponse…"
        onInput={(event) => { onChange(event.currentTarget.innerHTML); syncActiveFormats(); }}
        onKeyUp={syncActiveFormats} onMouseUp={syncActiveFormats}
        style={{ fontFamily: 'Georgia, "Times New Roman", serif', overflowWrap: "anywhere" }}
        className="min-h-24 max-h-56 w-full overflow-y-auto px-3 py-3 text-sm leading-relaxed outline-none empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] sm:min-h-28 [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc [&_img]:max-w-full" />
      <div className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">Mise en forme simple · liens sécurisés · séparateurs · boutons personnalisables</div>
    </div>
  );
}

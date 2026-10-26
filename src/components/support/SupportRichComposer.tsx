import { useEffect, useRef } from "react";
import { Bold, Italic, Link2, List, ListOrdered, Underline } from "lucide-react";
import { Button } from "@/components/ui/button";

type Props = { onChange: (html: string) => void; resetKey: number; disabled?: boolean };

export function SupportRichComposer({ onChange, resetKey, disabled = false }: Props) {
  const editorRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (editorRef.current) editorRef.current.innerHTML = "";
  }, [resetKey]);

  function command(name: string, value?: string) {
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
  }

  return (
    <div className="overflow-hidden rounded-xl border bg-background focus-within:ring-2 focus-within:ring-ring/30">
      <div className="flex flex-wrap items-center gap-1 border-b bg-muted/30 p-1.5" role="toolbar" aria-label="Mise en forme du message">
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Gras" title="Gras" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("bold")}><Bold className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Italique" title="Italique" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("italic")}><Italic className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Souligné" title="Souligné" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("underline")}><Underline className="h-4 w-4" /></Button>
        <span className="mx-1 h-5 w-px bg-border" />
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Ajouter un lien" title="Ajouter un lien" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("createLink")}><Link2 className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Liste à puces" title="Liste à puces" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("insertUnorderedList")}><List className="h-4 w-4" /></Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Liste numérotée" title="Liste numérotée" disabled={disabled} onMouseDown={(e) => e.preventDefault()} onClick={() => command("insertOrderedList")}><ListOrdered className="h-4 w-4" /></Button>
      </div>
      <div
        ref={editorRef}
        contentEditable={!disabled}
        suppressContentEditableWarning
        role="textbox"
        aria-label="Message à envoyer"
        aria-multiline="true"
        data-placeholder="Écrivez votre réponse…"
        onInput={(event) => onChange(event.currentTarget.innerHTML)}
        className="min-h-24 max-h-56 overflow-y-auto px-3 py-3 text-sm leading-relaxed outline-none empty:before:pointer-events-none empty:before:text-muted-foreground empty:before:content-[attr(data-placeholder)] [&_a]:text-primary [&_a]:underline [&_ol]:ml-5 [&_ol]:list-decimal [&_p]:my-1 [&_ul]:ml-5 [&_ul]:list-disc"
      />
      <div className="border-t px-3 py-1.5 text-[11px] text-muted-foreground">Mise en forme simple · liens sécurisés · affichage adapté au mobile</div>
    </div>
  );
}

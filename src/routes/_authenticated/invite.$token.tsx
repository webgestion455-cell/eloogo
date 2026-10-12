import { useEffect, useState } from "react";
import { createFileRoute, useNavigate, useParams, Link } from "@tanstack/react-router";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from "@/components/ui/card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { CheckCircle2, AlertTriangle, Building2, ShieldCheck, ArrowRight, LogOut } from "lucide-react";

export const Route = createFileRoute("/invite/$token")({
  component: InviteAcceptancePage,
});

export default function InviteAcceptancePage() {
  const { token } = useParams({ strict: false }) as { token: string };
  const navigate = useNavigate();

  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [invitation, setInvitation] = useState<{
    id: string;
    email: string;
    role: string;
    tenant_name?: string;
    tenant_slug?: string;
  } | null>(null);
  const [currentUserEmail, setCurrentUserEmail] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);

  // Pour nouvel utilisateur non connecté
  const [authMode, setAuthMode] = useState<"login" | "signup">("signup");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");

  useEffect(() => {
    async function loadData() {
      setLoading(true);
      setErrorMsg(null);

      // 1. Récupérer la session actuelle
      const { data: sessData } = await supabase.auth.getSession();
      const sessionUser = sessData?.session?.user ?? null;
      setCurrentUserEmail(sessionUser?.email ?? null);

      // 2. Vérifier l'invitation
      // Note: On interroge la table invitations via la fonction RPC ou la table
      const { data: inv, error: invErr } = await supabase
        .from("invitations")
        .select("id, email, role, accepted_at, tenant:tenants(id, name, slug)")
        .eq("token", token)
        .maybeSingle();

      if (invErr || !inv) {
        // Tentative d'acceptation directe si déjà connecté
        if (sessionUser) {
          const { data: slug, error: rpcErr } = await supabase.rpc("accept_invitation", { p_token: token });
          if (!rpcErr && slug) {
            navigate({ to: `/app/${slug}` });
            return;
          }
        }
        setErrorMsg("Ce lien d'invitation est invalide, a expiré ou a déjà été utilisé.");
        setLoading(false);
        return;
      }

      if (inv.accepted_at) {
        setErrorMsg("Cette invitation a déjà été acceptée.");
        setLoading(false);
        return;
      }

      const t = inv.tenant as any;
      setInvitation({
        id: inv.id,
        email: inv.email,
        role: inv.role,
        tenant_name: t?.name || "Votre entreprise",
        tenant_slug: t?.slug,
      });

      // Si l'utilisateur connecté correspond parfaitement à l'email invité, on peut accepter en 1 clic
      setLoading(false);
    }

    if (token) {
      loadData();
    }
  }, [token, navigate]);

  const handleAccept = async () => {
    setSubmitting(true);
    setErrorMsg(null);

    const { data: slug, error } = await supabase.rpc("accept_invitation", { p_token: token });

    if (error) {
      console.error("accept_invitation error:", error);
      if (error.message.includes("invalid_invitation")) {
        setErrorMsg(
          `Vous êtes connecté en tant que ${currentUserEmail}. Cette invitation est strictement réservée à l'adresse ${invitation?.email}. Veuillez vous déconnecter pour l'accepter.`
        );
      } else {
        setErrorMsg(error.message || "Impossible d'accepter l'invitation.");
      }
      setSubmitting(false);
      return;
    }

    setSuccess(true);
    setTimeout(() => {
      navigate({ to: `/app/${slug || invitation?.tenant_slug || ""}` });
    }, 1500);
  };

  const handleAuthAndAccept = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invitation) return;
    setSubmitting(true);
    setErrorMsg(null);

    try {
      if (authMode === "signup") {
        const { data: signData, error: signErr } = await supabase.auth.signUp({
          email: invitation.email,
          password,
          options: {
            data: { full_name: fullName },
          },
        });

        if (signErr) throw signErr;
        if (!signData.session) {
          setErrorMsg("Compte créé ! Veuillez vérifier vos e-mails pour confirmer votre adresse avant de vous connecter.");
          setSubmitting(false);
          return;
        }
      } else {
        const { error: logErr } = await supabase.auth.signInWithPassword({
          email: invitation.email,
          password,
        });
        if (logErr) throw logErr;
      }

      // Une fois authentifié avec le bon e-mail, on accepte l'invitation
      const { data: slug, error: rpcErr } = await supabase.rpc("accept_invitation", { p_token: token });
      if (rpcErr) throw rpcErr;

      setSuccess(true);
      setTimeout(() => {
        navigate({ to: `/app/${slug || invitation.tenant_slug || ""}` });
      }, 1200);
    } catch (err: any) {
      console.error("Auth error during invite:", err);
      setErrorMsg(err.message || "Une erreur est survenue lors de l'authentification.");
      setSubmitting(false);
    }
  };

  const handleSwitchAccount = async () => {
    await supabase.auth.signOut();
    setCurrentUserEmail(null);
  };

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <div className="text-center space-y-3">
          <div className="w-10 h-10 border-4 border-slate-900 border-t-transparent rounded-full animate-spin mx-auto" />
          <p className="text-sm font-medium text-slate-600">Vérification de l'invitation...</p>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <Card className="w-full max-w-lg shadow-xl border-slate-200/80 rounded-2xl overflow-hidden bg-white">
        <CardHeader className="text-center pb-4 pt-8 bg-slate-50/50 border-b border-slate-100">
          <div className="w-14 h-14 bg-slate-900 text-white rounded-2xl flex items-center justify-center mx-auto mb-3 shadow-md shadow-slate-900/10">
            <Building2 className="w-7 h-7 text-white" />
          </div>
          <CardTitle className="text-xl font-extrabold text-slate-900">
            {invitation ? invitation.tenant_name : "Invitation d'équipe"}
          </CardTitle>
          <CardDescription className="text-sm text-slate-500">
            Rejoignez l'espace d'administration et de gestion
          </CardDescription>
        </CardHeader>

        <CardContent className="pt-6 space-y-5">
          {errorMsg && (
            <Alert variant="destructive" className="rounded-xl border-red-200 bg-red-50 text-red-900">
              <AlertTriangle className="h-4 w-4" />
              <AlertTitle className="font-semibold">Attention</AlertTitle>
              <AlertDescription className="text-xs leading-relaxed mt-1">
                {errorMsg}
              </AlertDescription>
            </Alert>
          )}

          {success ? (
            <div className="text-center py-6 space-y-3">
              <CheckCircle2 className="w-12 h-12 text-emerald-600 mx-auto animate-bounce" />
              <h3 className="text-lg font-bold text-slate-900">Invitation acceptée avec succès !</h3>
              <p className="text-xs text-slate-500">Redirection vers votre tableau de bord en cours...</p>
            </div>
          ) : invitation ? (
            <>
              <div className="bg-slate-50 rounded-xl p-4 border border-slate-100 space-y-2 text-sm">
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Rôle attribué :</span>
                  <span className="font-bold text-slate-900 uppercase tracking-wider text-xs px-2.5 py-1 bg-white rounded-md border border-slate-200">
                    {invitation.role}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-slate-500">Email invité :</span>
                  <span className="font-mono text-xs font-semibold text-slate-800">{invitation.email}</span>
                </div>
              </div>

              {/* Cas 1 : Utilisateur déjà connecté avec le bon e-mail */}
              {currentUserEmail && currentUserEmail.toLowerCase() === invitation.email.toLowerCase() ? (
                <div className="space-y-4 pt-2">
                  <p className="text-xs text-slate-600 text-center">
                    Vous êtes connecté avec l'adresse <strong className="text-slate-900">{currentUserEmail}</strong>.
                  </p>
                  <Button
                    onClick={handleAccept}
                    disabled={submitting}
                    className="w-full h-12 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm shadow-md"
                  >
                    {submitting ? "Validation..." : "Accepter l'invitation & Continuer"}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </div>
              ) : currentUserEmail ? (
                /* Cas 2 : Utilisateur connecté avec un MAUVAIS compte */
                <div className="space-y-4 pt-2">
                  <div className="text-xs text-amber-800 bg-amber-50 p-3 rounded-xl border border-amber-200 leading-relaxed">
                    Vous êtes actuellement connecté avec <strong>{currentUserEmail}</strong>.<br />
                    Cette invitation a été envoyée exclusivement à <strong>{invitation.email}</strong>.
                  </div>
                  <Button
                    onClick={handleSwitchAccount}
                    variant="outline"
                    className="w-full h-11 rounded-xl border-slate-300 text-slate-700 font-medium text-xs"
                  >
                    <LogOut className="w-4 h-4 mr-2" />
                    Changer de compte / Se déconnecter
                  </Button>
                </div>
              ) : (
                /* Cas 3 : Utilisateur non connecté -> Formulaire direct avec email verrouillé */
                <form onSubmit={handleAuthAndAccept} className="space-y-4 pt-1">
                  <div className="flex border-b border-slate-200 pb-2 gap-4 text-xs font-semibold">
                    <button
                      type="button"
                      onClick={() => setAuthMode("signup")}
                      className={`pb-1 ${authMode === "signup" ? "border-b-2 border-slate-900 text-slate-900" : "text-slate-400"}`}
                    >
                      Nouveau compte
                    </button>
                    <button
                      type="button"
                      onClick={() => setAuthMode("login")}
                      className={`pb-1 ${authMode === "login" ? "border-b-2 border-slate-900 text-slate-900" : "text-slate-400"}`}
                    >
                      J'ai déjà un compte
                    </button>
                  </div>

                  <div className="space-y-3 text-left">
                    <div>
                      <Label className="text-xs text-slate-600">Adresse e-mail</Label>
                      <Input
                        type="email"
                        value={invitation.email}
                        disabled
                        className="h-10 mt-1 bg-slate-100 font-mono text-xs text-slate-700"
                      />
                    </div>

                    {authMode === "signup" && (
                      <div>
                        <Label className="text-xs text-slate-600">Nom complet</Label>
                        <Input
                          type="text"
                          required
                          value={fullName}
                          onChange={(e) => setFullName(e.target.value)}
                          placeholder="Ex: Jean Dupont"
                          className="h-10 mt-1 text-sm rounded-lg"
                        />
                      </div>
                    )}

                    <div>
                      <Label className="text-xs text-slate-600">
                        {authMode === "signup" ? "Créez votre mot de passe" : "Votre mot de passe"}
                      </Label>
                      <Input
                        type="password"
                        required
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="h-10 mt-1 text-sm rounded-lg"
                      />
                    </div>
                  </div>

                  <Button
                    type="submit"
                    disabled={submitting}
                    className="w-full h-11 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs shadow-md mt-2"
                  >
                    {submitting
                      ? "Traitement..."
                      : authMode === "signup"
                      ? "Créer mon compte & Accepter"
                      : "Se connecter & Accepter"}
                    <ArrowRight className="w-4 h-4 ml-2" />
                  </Button>
                </form>
              )}
            </>
          ) : (
            <div className="text-center py-4">
              <Link to="/" className="text-xs text-slate-600 underline font-medium">
                Retour à l'accueil
              </Link>
            </div>
          )}
        </CardContent>

        <CardFooter className="justify-center py-4 bg-slate-50/50 border-t border-slate-100">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
            Accès sécurisé et chiffré par ElooGo
          </div>
        </CardFooter>
      </Card>
    </div>
  );
}

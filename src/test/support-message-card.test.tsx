import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportMessageCard } from "@/components/support/SupportMessageCard";

describe("SupportMessageCard", () => {
  it("renders business messages with a professional SVG avatar", () => {
    render(
      <SupportMessageCard
        senderType="business"
        senderId="business-user"
        body={"Bonjour\nNous avons besoin d’aide."}
        createdAt="2026-10-20T10:30:00.000Z"
        businessName="École Horizon"
      />,
    );

    expect(screen.getByRole("heading", { name: "École Horizon" })).toBeInTheDocument();
    expect(screen.getByText("Entreprise")).toBeInTheDocument();
    expect(screen.getByText(/Nous avons besoin d’aide/)).toBeInTheDocument();
    expect(screen.getByLabelText("Profil de l’entreprise École Horizon").querySelector("svg")).toBeInTheDocument();
  });

  it("uses the shared message timestamp format in the recipient's local time zone", () => {
    render(
      <SupportMessageCard
        senderType="business"
        senderId="business-user"
        body="Bonjour"
        createdAt="2026-05-22T09:30:00.000Z"
        businessName="École Horizon"
      />,
    );

    const timestamp = document.querySelector("time");
    expect(timestamp).not.toBeNull();
    expect(timestamp).toHaveAttribute("dateTime", "2026-05-22T09:30:00.000Z");
    expect(timestamp.textContent).toMatch(/^May 22, 2026, \d{2}:\d{2} UTC[+-]\d{1,2}(?::\d{2})?$/);
  });

  it("renders branded support replies, full-width body, and spaced agent signature", () => {
    render(
      <SupportMessageCard
        senderType="eloogo"
        senderId="agent-1"
        body="Votre demande a bien été prise en compte."
        createdAt="2026-10-20T10:30:00.000Z"
        businessName="École Horizon"
        agent={{ user_id: "agent-1", display_name: "Elisabeth Martin", role: "support", avatar_url: "https://eloogo.app/avatar.jpg", professional_title: "Conseillère Senior du Support Client", email_signoff: "Bien à vous," }}
      />,
    );

    expect(screen.getByRole("heading", { name: /Elisabeth.*ELOOGO/ })).toBeInTheDocument();
    expect(screen.getByText("(ELOOGO)")).toBeInTheDocument();
    expect(screen.queryByText("Communication officielle")).not.toBeInTheDocument();
    expect(screen.getByText(/Conseillère Senior du Support Client/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo de profil de Elisabeth Martin" })).toHaveAttribute("src", "https://eloogo.app/avatar.jpg");
    expect(screen.getByText(/Oct 20, 2026/)).toBeInTheDocument();
    expect(screen.getByText("Bien à vous,")).toBeInTheDocument();
    const companySignature = screen.getByText("ELOOGO", { exact: true });
    expect(companySignature).toBeInTheDocument();
    expect(companySignature).toHaveClass("font-normal");
    expect(screen.getByRole("heading", { name: /Elisabeth.*ELOOGO/ })).toHaveClass("text-[15px]");
    expect(document.querySelector("time")).toHaveClass("text-[13px]");
    expect(screen.getByText("Votre demande a bien été prise en compte.").parentElement).toHaveStyle({ fontFamily: 'Georgia, "Times New Roman", serif' });
    expect(screen.queryByText(/Tous droits réservés/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ElooGo — Site officiel" })).not.toBeInTheDocument();
  });

  it("decodes HTML apostrophe entities in support conversations", () => {
    render(<SupportMessageCard senderType="visitor" senderId="" visitorName="Roony" body={"Bell&#39;Aube"} createdAt="2026-10-20T10:30:00.000Z" businessName="ElooGo" />);
    expect(screen.getByText("Bell'Aube")).toBeInTheDocument();
  });

  it("uses the ElooGo logo when an agent has no profile photo", () => {
    render(<SupportMessageCard senderType="eloogo" senderId="agent-2" body="Bonjour" createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" agent={{ user_id: "agent-2", display_name: "Jean Doe" }} />);
    expect(screen.getByLabelText("Profil de l’agent ElooGo").querySelector("svg")).toBeInTheDocument();
  });

  it("shows the full support-agent name, branded avatar and signature", () => {
    render(<SupportMessageCard senderType="eloogo" senderId="agent-2" body="Bonjour" createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" agent={{ user_id: "agent-2", display_name: "Jean Doe" }} />);
    expect(screen.getByRole("heading", { name: /Jean Doe.*ELOOGO/ })).toBeInTheDocument();
    expect(screen.getByLabelText("Profil de l’agent ElooGo")).toBeInTheDocument();
    expect(screen.getByText("Cordialement,")).toBeInTheDocument();
  });

  it("renders public visitors with the same card layout without assigning them an ElooGo label or signature", () => {
    render(<SupportMessageCard senderType="visitor" senderId="" visitorName="Roony" body="Bonjour" createdAt="2026-10-20T10:30:00.000Z" businessName="ElooGo" />);
    expect(screen.getByRole("heading", { name: "Roony" })).toBeInTheDocument();
    expect(screen.getByText("Visiteur")).toBeInTheDocument();
    expect(screen.queryByText("(ElooGo)")).not.toBeInTheDocument();
    expect(screen.queryByText("Cordialement,")).not.toBeInTheDocument();
  });

  it("removes drafting instructions accidentally included in old messages", () => {
    render(<SupportMessageCard senderType="business" senderId="business-user" body={"Bonjour.\\n\\nUtilisez une ligne vide pour séparer les paragraphes."} createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" />);
    expect(screen.getByText("Bonjour.")).toBeInTheDocument();
    expect(screen.queryByText(/Utilisez une ligne vide/)).not.toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportMessageCard } from "@/components/support/SupportMessageCard";

describe("SupportMessageCard", () => {
  it("renders business messages with the blank avatar and business signature", () => {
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
    expect(screen.getByLabelText("Photo de profil de l’entreprise non renseignée")).toBeInTheDocument();
  });

  it("renders branded support replies and agent signature", () => {
    render(
      <SupportMessageCard
        senderType="eloogo"
        senderId="agent-1"
        body="Votre demande a bien été prise en compte."
        createdAt="2026-10-20T10:30:00.000Z"
        businessName="École Horizon"
        agent={{ user_id: "agent-1", display_name: "Elisabeth Martin", role: "support", avatar_url: "https://eloogo.app/avatar.jpg" }}
      />,
    );

    expect(screen.getByRole("heading", { name: /Elisabeth.*ElooGo/ })).toBeInTheDocument();
    expect(screen.queryByText("Elisabeth Martin")).not.toBeInTheDocument();
    expect(screen.getByText("(ElooGo)")).toBeInTheDocument();
    expect(screen.getByText("Communication officielle")).toBeInTheDocument();
    expect(screen.getAllByText(/Spécialiste du service client/).length).toBeGreaterThan(0);
    expect(screen.getByRole("img", { name: "Photo de profil de Elisabeth" })).toHaveAttribute("src", "https://eloogo.app/avatar.jpg");
    expect(screen.getByText(/20\/10\/2026/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "ElooGo — Site officiel" })).toHaveAttribute("href", "https://eloogo.app/");
  });

  it("removes drafting instructions accidentally included in old messages", () => {
    render(<SupportMessageCard senderType="business" senderId="business-user" body={"Bonjour.\\n\\nUtilisez une ligne vide pour séparer les paragraphes."} createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" />);
    expect(screen.getByText("Bonjour.")).toBeInTheDocument();
    expect(screen.queryByText(/Utilisez une ligne vide/)).not.toBeInTheDocument();
  });
});

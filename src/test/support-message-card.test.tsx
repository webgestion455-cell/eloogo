import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { SupportMessageCard } from "@/components/support/SupportMessageCard";

describe("SupportMessageCard", () => {
  it("renders business messages with the company initial avatar", () => {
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
    expect(screen.getByLabelText("Logo de École Horizon")).toHaveTextContent("É");
  });

  it("formats timestamps in English with the recipient's local time zone", () => {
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
    expect(timestamp.textContent).toMatch(/^May 22, 2026, \d{2}:\d{2} GMT/);
  });

  it("renders branded support replies, full-width body, and spaced agent signature", () => {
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
    expect(screen.queryByText("Communication officielle")).not.toBeInTheDocument();
    expect(screen.getByText(/Spécialiste du service client/)).toBeInTheDocument();
    expect(screen.getByRole("img", { name: "Photo de profil de Elisabeth" })).toHaveAttribute("src", "https://eloogo.app/avatar.jpg");
    expect(screen.getByText(/October 20, 2026/)).toBeInTheDocument();
    expect(screen.getByText("Cordialement,")).toBeInTheDocument();
    expect(screen.getByText("ELOOGO")).toBeInTheDocument();
    expect(screen.queryByText(/Tous droits réservés/)).not.toBeInTheDocument();
    expect(screen.queryByRole("link", { name: "ElooGo — Site officiel" })).not.toBeInTheDocument();
  });

  it("uses the ElooGo logo when an agent has no profile photo", () => {
    render(<SupportMessageCard senderType="eloogo" senderId="agent-2" body="Bonjour" createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" agent={{ user_id: "agent-2", display_name: "Jean Doe" }} />);
    expect(screen.getByLabelText("Logo ElooGo")).toBeInTheDocument();
  });

  it("removes drafting instructions accidentally included in old messages", () => {
    render(<SupportMessageCard senderType="business" senderId="business-user" body={"Bonjour.\\n\\nUtilisez une ligne vide pour séparer les paragraphes."} createdAt="2026-10-20T10:30:00.000Z" businessName="École Horizon" />);
    expect(screen.getByText("Bonjour.")).toBeInTheDocument();
    expect(screen.queryByText(/Utilisez une ligne vide/)).not.toBeInTheDocument();
  });
});

import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { MessageBody } from "@/components/messaging/MessageBody";

describe("MessageBody", () => {
  it("renders HTTPS URLs as visible, safe links", () => {
    render(<MessageBody body="Consultez https://example.com/commande." />);
    const link = screen.getByRole("link", { name: "Ouvrir le lien example.com dans un nouvel onglet" });
    expect(link).toHaveAttribute("href", "https://example.com/commande");
    expect(link).toHaveAttribute("rel", "noopener noreferrer nofollow");
    expect(link).toHaveAttribute("target", "_blank");
  });

  it("preserves separate paragraphs and newlines", () => {
    const { container } = render(<MessageBody body={"Premier paragraphe\nligne 2\n\nDeuxième paragraphe"} />);
    expect(container.querySelectorAll("p")).toHaveLength(2);
    expect(container.textContent).toContain("Premier paragraphe");
    expect(container.textContent).toContain("Deuxième paragraphe");
  });

  it("keeps the signature separator attached to the sender name while the title can wrap", () => {
    const { container } = render(<MessageBody body={"Elisabeth | Spécialiste senior du service client"} />);
    expect(container.textContent).toBe("Elisabeth\u00a0| Spécialiste senior du service client");
  });

  it("decodes HTML apostrophe entities in conversation text", () => {
    const { container } = render(<MessageBody body={"Bell&#39;Aube"} />);
    expect(container.textContent).toBe("Bell'Aube");
  });

  it("does not convert unsafe protocols into links", () => {
    render(<MessageBody body="javascript:alert(1)" />);
    expect(screen.queryByRole("link")).not.toBeInTheDocument();
  });
});

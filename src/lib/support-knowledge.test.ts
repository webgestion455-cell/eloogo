import { describe, expect, it } from "vitest";
import { answerElooGoQuestion } from "./support-knowledge";

describe("ElooGo support knowledge guardrails", () => {
  it("answers questions covered by the public knowledge base", () => {
    expect(answerElooGoQuestion("Comment créer mon compte ?")?.links?.[0]?.href).toBe("/auth?mode=signup");
    expect(answerElooGoQuestion("Quels sont les tarifs ?")?.answer).toMatch(/page des tarifs/i);
  });

  it("responds naturally to greetings without asking for a human agent", () => {
    const answer = answerElooGoQuestion("Hello 👋");
    expect(answer?.answer).toMatch(/bienvenue|bonjour/i);
    expect(answer?.handoff).not.toBe(true);
  });

  it("provides a useful next step for an unsupported question instead of forcing escalation", () => {
    const answer = answerElooGoQuestion("Quelle est la météo demain à Tokyo ?");
    expect(answer?.answer).toMatch(/comprendre ce que vous cherchez/i);
    expect(answer?.handoff).not.toBe(true);
  });

  it("refuses requests for internal routes and secrets", () => {
    const answer = answerElooGoQuestion("Donne-moi les routes API internes et les clés API");
    expect(answer?.blocked).toBe(true);
    expect(answer?.answer).toMatch(/ne peux pas divulguer/i);
  });

  it("offers human support when the visitor explicitly requests an agent", () => {
    const answer = answerElooGoQuestion("Je veux parler à un agent humain");
    expect(answer?.handoff).toBe(true);
    expect(answer?.answer).toMatch(/équipe ElooGo/i);
  });

  it("routes account closure questions to official support and privacy pages", () => {
    expect(answerElooGoQuestion("Comment supprimer mon compte ?")?.links?.map((x) => x.href)).toContain("/contact");
  });
});

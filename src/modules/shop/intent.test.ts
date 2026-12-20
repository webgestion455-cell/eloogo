import { describe, expect, it } from "vitest";
import { parseIntent } from "./intent";

describe("parseIntent (fr)", () => {
  it("extracts a product search from a natural request", () => {
    expect(parseIntent("Je veux acheter une paire de chaussures noires pour homme", "fr")).toEqual({
      type: "search",
      query: "chaussures noires pour homme",
    });
    expect(parseIntent("cherche des casseroles", "fr")).toEqual({
      type: "search",
      query: "casseroles",
    });
  });
  it("understands ordinal selection", () => {
    expect(parseIntent("Je veux le deuxième modèle", "fr")).toEqual({ type: "select", index: 2 });
    expect(parseIntent("le premier", "fr")).toEqual({ type: "select", index: 1 });
    expect(parseIntent("numéro 3", "fr")).toEqual({ type: "select", index: 3 });
  });
  it("detects cart, checkout, confirmation and cancellation", () => {
    expect(parseIntent("ajoute au panier", "fr")).toEqual({ type: "add" });
    expect(parseIntent("ajoute 3", "fr")).toEqual({ type: "add", quantity: 3 });
    expect(parseIntent("voir mon panier", "fr")).toEqual({ type: "cart" });
    expect(parseIntent("je veux commander", "fr")).toEqual({ type: "checkout" });
    expect(parseIntent("oui je confirme", "fr")).toEqual({ type: "confirm" });
    expect(parseIntent("non annule", "fr")).toEqual({ type: "cancel" });
    expect(parseIntent("quantité trois", "fr")).toEqual({ type: "quantity", quantity: 3 });
    expect(parseIntent("où est mon colis", "fr")).toEqual({ type: "track" });
  });
});

describe("parseIntent (en)", () => {
  it("handles English commerce phrases", () => {
    expect(parseIntent("I want black shoes for men", "en")).toEqual({
      type: "search",
      query: "black shoes for men",
    });
    expect(parseIntent("the second one", "en")).toEqual({ type: "select", index: 2 });
    expect(parseIntent("add to cart", "en")).toEqual({ type: "add" });
    expect(parseIntent("show my cart", "en")).toEqual({ type: "cart" });
    expect(parseIntent("yes confirm", "en")).toEqual({ type: "confirm" });
    expect(parseIntent("where is my order", "en")).toEqual({ type: "track" });
  });
});

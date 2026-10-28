import { theme } from "../src/theme";
describe("ElooGo mobile design tokens", () => {
  it("defines brand colors and consistent spacing", () => {
    expect(theme.colors.ink).toBe("#171519");
    expect(theme.colors.primary).toBe("#E83E8C");
    expect(theme.spacing.xl).toBeGreaterThan(theme.spacing.lg);
    expect(theme.radius.lg).toBeGreaterThan(theme.radius.md);
  });
});
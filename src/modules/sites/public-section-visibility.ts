type PublicSectionRecord = { kind: string; status?: string | null };

/**
 * Public collection sections are only navigation destinations when they have
 * published content. Never expose empty editorial modules or back-office hints
 * to customers on a tenant's public website.
 */
export function shouldRenderContentSection(
  type: string,
  records: readonly PublicSectionRecord[],
): boolean {
  if (type === "faq") return records.some((record) => record.kind === "faq");
  if (type === "testimonials") return records.some((record) => record.kind === "testimonial");
  if (type === "articles") {
    return records.some((record) => record.kind === "article" && record.status === "publié");
  }
  return true;
}

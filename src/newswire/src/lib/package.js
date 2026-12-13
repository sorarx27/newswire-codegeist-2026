import { escapeHtml, markdownToHtml } from "./text";

// Builds the WordPress-ready package from the writer's JSON output.
export function buildPackage({ headline, headlineVariants = [], deck, bodyMarkdown, metaDescription, tags = [] }) {
  const html = `<article>
<h1>${escapeHtml(headline)}</h1>
<p><em>${escapeHtml(deck || "")}</em></p>
${markdownToHtml(bodyMarkdown)}
</article>`;

  return {
    headline,
    headlineVariants,
    deck,
    markdown: bodyMarkdown,
    html,
    metaDescription,
    tags,
  };
}

import DOMPurify from "dompurify";
import MarkdownIt, { type RendererRule } from "markdown-it";

const markdown = new MarkdownIt({
  html: false,
  linkify: true,
  typographer: false,
});

markdown.linkify.set({ fuzzyLink: false, fuzzyEmail: false });
markdown.validateLink = isAllowedLink;

const tokenClasses: Record<string, string> = {
  blockquote_open:
    "my-2 border-l-2 border-[var(--ek-panel-border)] pl-3 text-[var(--ek-text-muted)] first:mt-0 last:mb-0",
  bullet_list_open: "my-2 list-disc pl-5 first:mt-0 last:mb-0",
  heading_open:
    "my-3 text-[0.9375rem] font-semibold leading-[1.4] tracking-normal first:mt-0 last:mb-0",
  hr: "my-2 border-0 border-t border-[var(--ek-panel-border)] first:mt-0 last:mb-0",
  list_item_open: "mt-1 first:mt-0",
  ordered_list_open: "my-2 list-decimal pl-5 first:mt-0 last:mb-0",
  paragraph_open: "my-2 first:mt-0 last:mb-0",
  table_open: "my-2 block max-w-full overflow-x-auto border-collapse first:mt-0 last:mb-0",
  td_open: "border border-[var(--ek-panel-border)] px-2 py-1.5 text-left align-top",
  th_open:
    "border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] px-2 py-1.5 text-left font-semibold align-top",
};

for (const [rule, classes] of Object.entries(tokenClasses)) {
  markdown.renderer.rules[rule] = renderTokenWithClasses(classes);
}

const linkClasses = "text-[var(--ek-accent)] underline underline-offset-2";

markdown.renderer.rules.link_open = (tokens, index, options, _environment, renderer) => {
  const token = tokens[index];
  const href = token?.attrGet("href");
  if (!token || !href || !isAllowedLink(String(href))) return "";
  token.attrJoin("class", linkClasses);
  token.attrSet("target", "_blank");
  token.attrSet("rel", "noopener noreferrer");
  return renderer.renderToken(tokens, index, options);
};

markdown.renderer.rules.code_inline = (tokens, index) =>
  `<code class="rounded bg-[var(--ek-panel-surface)] px-1 py-0.5 font-mono text-xs [overflow-wrap:anywhere]">${markdown.utils.escapeHtml(tokens[index]?.content ?? "")}</code>`;

const renderCodeBlock: RendererRule = (tokens, index) =>
  `<pre class="my-2 max-w-full overflow-x-auto whitespace-pre rounded border border-[var(--ek-panel-border)] bg-[var(--ek-panel-surface)] p-2.5 font-mono text-xs leading-6 first:mt-0 last:mb-0"><code>${markdown.utils.escapeHtml(tokens[index]?.content ?? "")}</code></pre>\n`;

markdown.renderer.rules.code_block = renderCodeBlock;
markdown.renderer.rules.fence = renderCodeBlock;

markdown.renderer.rules.image = (tokens, index) => {
  const token = tokens[index];
  const alternativeText = token?.content.trim() ?? "";
  if (alternativeText) return markdown.utils.escapeHtml(alternativeText);
  const source = token?.attrGet("src");
  if (!source || !isAllowedLink(String(source))) return "";
  const escapedSource = markdown.utils.escapeHtml(String(source));
  return `<a class="${linkClasses}" href="${escapedSource}" target="_blank" rel="noopener noreferrer">${escapedSource}</a>`;
};

function renderTokenWithClasses(classes: string): RendererRule {
  return (tokens, index, options, _environment, renderer) => {
    tokens[index]?.attrJoin("class", classes);
    return renderer.renderToken(tokens, index, options);
  };
}

function isAllowedLink(value: string): boolean {
  try {
    const protocol = new URL(value).protocol;
    return protocol === "http:" || protocol === "https:";
  } catch {
    return false;
  }
}

export function renderAgentFormattedReply(content: string): string {
  return DOMPurify.sanitize(markdown.render(content), {
    ALLOWED_TAGS: [
      "a",
      "blockquote",
      "br",
      "code",
      "em",
      "h1",
      "h2",
      "h3",
      "h4",
      "h5",
      "h6",
      "hr",
      "li",
      "ol",
      "p",
      "pre",
      "s",
      "strong",
      "table",
      "tbody",
      "td",
      "th",
      "thead",
      "tr",
      "ul",
    ],
    ALLOWED_ATTR: ["class", "href", "rel", "start", "target"],
    ALLOW_ARIA_ATTR: false,
    ALLOW_DATA_ATTR: false,
  });
}

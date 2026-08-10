import { Fragment, type ReactNode } from "react";

type ReplyBlock =
  | { kind: "code"; content: string }
  | { kind: "heading"; level: number; content: string }
  | { kind: "list"; ordered: boolean; items: string[] }
  | { kind: "paragraph"; content: string };

function parseBlocks(content: string): ReplyBlock[] {
  const lines = content.replaceAll("\r\n", "\n").split("\n");
  const blocks: ReplyBlock[] = [];
  let paragraph: string[] = [];

  function flushParagraph(): void {
    if (paragraph.length === 0) return;
    blocks.push({ kind: "paragraph", content: paragraph.join("\n") });
    paragraph = [];
  }

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";
    if (line.startsWith("```")) {
      flushParagraph();
      const code: string[] = [];
      index += 1;
      while (index < lines.length && !lines[index]?.startsWith("```")) {
        code.push(lines[index] ?? "");
        index += 1;
      }
      blocks.push({ kind: "code", content: code.join("\n") });
      continue;
    }

    const heading = /^(#{1,6})\s+(.+)$/.exec(line);
    if (heading) {
      flushParagraph();
      blocks.push({
        kind: "heading",
        level: heading[1]?.length ?? 1,
        content: heading[2] ?? "",
      });
      continue;
    }

    const listItem = /^(\s*)([-*+] |\d+\. )(.+)$/.exec(line);
    if (listItem) {
      flushParagraph();
      const ordered = /\d/.test(listItem[2] ?? "");
      const items = [listItem[3] ?? ""];
      while (index + 1 < lines.length) {
        const next = /^(\s*)([-*+] |\d+\. )(.+)$/.exec(lines[index + 1] ?? "");
        if (!next || /\d/.test(next[2] ?? "") !== ordered) break;
        items.push(next[3] ?? "");
        index += 1;
      }
      blocks.push({ kind: "list", ordered, items });
      continue;
    }

    if (line.trim() === "") flushParagraph();
    else paragraph.push(line);
  }
  flushParagraph();
  return blocks;
}

function allowedHref(value: string): string | undefined {
  try {
    const url = new URL(value);
    return url.protocol === "http:" || url.protocol === "https:" ? url.href : undefined;
  } catch {
    return undefined;
  }
}

function renderInline(content: string): ReactNode[] {
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\[[^\]]+\]\([^)]+\))/g;
  const result: ReactNode[] = [];
  let cursor = 0;

  for (const match of content.matchAll(pattern)) {
    const index = match.index;
    if (index > cursor) result.push(content.slice(cursor, index));
    const token = match[0];
    if (token.startsWith("**")) {
      result.push(<strong key={index}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      result.push(<code key={index}>{token.slice(1, -1)}</code>);
    } else {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link ? allowedHref(link[2] ?? "") : undefined;
      result.push(
        href ? (
          <a key={index} href={href} target="_blank" rel="noopener noreferrer">
            {link?.[1]}
          </a>
        ) : (
          token
        ),
      );
    }
    cursor = index + token.length;
  }
  if (cursor < content.length) result.push(content.slice(cursor));
  return result;
}

function Heading({ level, children }: { level: number; children: ReactNode }) {
  if (level === 1) return <h1>{children}</h1>;
  if (level === 2) return <h2>{children}</h2>;
  if (level === 3) return <h3>{children}</h3>;
  if (level === 4) return <h4>{children}</h4>;
  if (level === 5) return <h5>{children}</h5>;
  return <h6>{children}</h6>;
}

export function AgentFormattedReply({ content }: { content: string }) {
  return (
    <div className="ek-editor-react__agent-reply">
      {parseBlocks(content).map((block, index) => {
        if (block.kind === "code") return <pre key={index}>{block.content}</pre>;
        if (block.kind === "heading") {
          return (
            <Heading key={index} level={block.level}>
              {renderInline(block.content)}
            </Heading>
          );
        }
        if (block.kind === "list") {
          const List = block.ordered ? "ol" : "ul";
          return (
            <List key={index}>
              {block.items.map((item, itemIndex) => (
                <li key={itemIndex}>{renderInline(item)}</li>
              ))}
            </List>
          );
        }
        return (
          <p key={index}>
            {block.content.split("\n").map((line, lineIndex) => (
              <Fragment key={lineIndex}>
                {lineIndex > 0 ? <br /> : null}
                {renderInline(line)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

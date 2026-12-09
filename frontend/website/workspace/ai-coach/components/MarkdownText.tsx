import type { ReactNode } from "react";

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokens: ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const raw = match[0];
    if (raw.startsWith("**") && raw.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {raw.slice(2, -2)}
        </strong>,
      );
    } else if (raw.startsWith("`") && raw.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded bg-background-secondary px-1 py-0.5 font-mono text-[11px] text-foreground"
        >
          {raw.slice(1, -1)}
        </code>,
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

/**
 * Dependency-free safe Markdown renderer supporting headings, bold, inline code,
 * unordered lists, ordered lists, and paragraphs without dangerouslySetInnerHTML.
 */
export function MarkdownText({ content }: { content: string }) {
  const lines = content.split(/\r?\n/);
  const blocks: ReactNode[] = [];
  let listItems: { ordered: boolean; items: string[] } | null = null;
  let key = 0;

  const flushList = () => {
    if (!listItems) return;
    const Tag = listItems.ordered ? "ol" : "ul";
    blocks.push(
      <Tag
        key={key++}
        className={
          listItems.ordered
            ? "list-decimal space-y-1 pl-5 text-xs leading-relaxed text-foreground"
            : "list-disc space-y-1 pl-5 text-xs leading-relaxed text-foreground"
        }
      >
        {listItems.items.map((item, idx) => (
          <li key={idx}>{renderInlineMarkdown(item)}</li>
        ))}
      </Tag>,
    );
    listItems = null;
  };

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) {
      flushList();
      continue;
    }

    if (line.startsWith("### ") || line.startsWith("## ") || line.startsWith("# ")) {
      flushList();
      const text = line.replace(/^#{1,3}\s+/, "");
      blocks.push(
        <div key={key++} className="pt-1 text-xs font-semibold text-foreground">
          {renderInlineMarkdown(text)}
        </div>,
      );
      continue;
    }

    const ulMatch = /^[-*•]\s+(.+)$/.exec(line);
    if (ulMatch) {
      if (!listItems || listItems.ordered) {
        flushList();
        listItems = { ordered: false, items: [] };
      }
      listItems.items.push(ulMatch[1]);
      continue;
    }

    const olMatch = /^\d+\.\s+(.+)$/.exec(line);
    if (olMatch) {
      if (!listItems || !listItems.ordered) {
        flushList();
        listItems = { ordered: true, items: [] };
      }
      listItems.items.push(olMatch[1]);
      continue;
    }

    flushList();
    blocks.push(
      <p key={key++} className="text-xs leading-relaxed text-foreground">
        {renderInlineMarkdown(line)}
      </p>,
    );
  }

  flushList();

  return <div className="space-y-2">{blocks}</div>;
}


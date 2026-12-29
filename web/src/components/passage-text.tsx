import type { ReactNode } from "react";

type Block = { kind: "p" | "ul" | "ol"; items: string[] };

const MARKER = /^(-|\d+\.)\s+/;

/**
 * Splits a passage of the demonstration documents into paragraphs and lists. Only the plain
 * Markdown the documents use: "- " and "1. " items, indented continuation lines, blank lines
 * between paragraphs, and **bold**. Everything is rendered as text, never as HTML.
 */
function parse(text: string): Block[] {
  const blocks: Block[] = [];
  let current = null as Block | null; // "as": TypeScript would otherwise narrow it to null in the loop
  for (const line of text.split("\n")) {
    if (!line.trim()) {
      current = null;
      continue;
    }
    const marker = MARKER.exec(line);
    if (marker) {
      const kind = marker[1] === "-" ? "ul" : "ol";
      if (current?.kind !== kind) {
        current = { kind, items: [] };
        blocks.push(current);
      }
      current.items.push(line.slice(marker[0].length).trim());
    } else if (current && (current.kind === "p" || /^\s/.test(line))) {
      current.items[current.items.length - 1] += ` ${line.trim()}`;
    } else {
      current = { kind: "p", items: [line.trim()] };
      blocks.push(current);
    }
  }
  return blocks;
}

/** Text with **bold** parts; the odd pieces of the split are the bold ones. */
function Inline({ text }: { text: string }) {
  return text.split(/\*\*(.+?)\*\*/).map((piece, i) => (i % 2 ? <strong key={i}>{piece}</strong> : piece));
}

export function PassageText({ text }: { text: string }): ReactNode {
  return (
    <div className="space-y-2 text-sm leading-relaxed">
      {parse(text).map((block, i) => {
        if (block.kind === "p") {
          return (
            <p key={i}>
              <Inline text={block.items[0]} />
            </p>
          );
        }
        const List = block.kind;
        return (
          <List key={i} className={`space-y-1 pl-5 ${block.kind === "ul" ? "list-disc" : "list-decimal"}`}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

/** The id of a passage's section on its document page, so search results can link to it. */
export function sectionAnchor(section: string): string {
  return `section-${section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

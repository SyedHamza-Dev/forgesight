import Link from "next/link";
import type { ReactNode } from "react";

import { cn } from "@/lib/utils";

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

/** Text with **bold** parts, and a link wherever another document is mentioned ("see DOC-02"). */
function Inline({ text }: { text: string }) {
  return text.split(/(\*\*.+?\*\*|\bDOC-\d+\b)/).map((piece, i) => {
    if (i % 2 === 0) return piece;
    if (piece.startsWith("**")) {
      return (
        <strong key={i} className="font-semibold">
          {piece.slice(2, -2)}
        </strong>
      );
    }
    return (
      <Link key={i} href={`/knowledge/${piece}`} className="text-brand-text underline-offset-2 hover:underline">
        {piece}
      </Link>
    );
  });
}

export function PassageText({ text, className }: { text: string; className?: string }): ReactNode {
  return (
    <div className={cn("space-y-3 text-sm leading-relaxed", className)}>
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
          <List
            key={i}
            className={cn(
              "space-y-1.5 pl-5 marker:text-muted-foreground",
              block.kind === "ul" ? "list-disc" : "numeric list-decimal",
            )}
          >
            {block.items.map((item, j) => (
              <li key={j} className="pl-1">
                <Inline text={item} />
              </li>
            ))}
          </List>
        );
      })}
    </div>
  );
}

/** A passage as one line of plain text, for a short preview. */
export function plainText(text: string): string {
  return parse(text)
    .flatMap((block) => block.items)
    .join(" ")
    .replaceAll("**", "");
}

/** The id of a passage's section on its document page, so search results can link to it. */
export function sectionAnchor(section: string): string {
  return `section-${section.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")}`;
}

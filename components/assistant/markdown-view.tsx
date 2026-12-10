"use client";

import * as React from "react";

function renderInline(text: string): React.ReactNode[] {
  const tokens: React.ReactNode[] = [];
  const pattern = /(\*\*[^*]+\*\*|`[^`]+`|\*[^*]+\*)/g;
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let key = 0;

  while ((match = pattern.exec(text)) !== null) {
    if (match.index > lastIndex) {
      tokens.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith("**") && token.endsWith("**")) {
      tokens.push(
        <strong key={key++} className="font-semibold text-foreground">
          {token.slice(2, -2)}
        </strong>
      );
    } else if (token.startsWith("`") && token.endsWith("`")) {
      tokens.push(
        <code
          key={key++}
          className="rounded-md bg-secondary px-1.5 py-0.5 font-mono text-[12px] text-indigo-500 dark:text-indigo-300"
        >
          {token.slice(1, -1)}
        </code>
      );
    } else if (token.startsWith("*") && token.endsWith("*")) {
      tokens.push(
        <em key={key++} className="italic">
          {token.slice(1, -1)}
        </em>
      );
    }
    lastIndex = pattern.lastIndex;
  }

  if (lastIndex < text.length) {
    tokens.push(text.slice(lastIndex));
  }
  return tokens;
}

export function MarkdownView({ content }: { content: string }) {
  const blocks = content.split(/```/);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed break-words">
      {blocks.map((block, bIdx) => {
        if (bIdx % 2 === 1) {
          const lines = block.split("\n");
          const codeBody =
            lines.length > 1 && /^[a-zA-Z0-9_-]+$/.test(lines[0].trim())
              ? lines.slice(1).join("\n")
              : block;
          return (
            <pre
              key={bIdx}
              className="overflow-x-auto rounded-xl border border-border bg-slate-950 p-3 font-mono text-xs text-slate-100"
            >
              <code>{codeBody.trim()}</code>
            </pre>
          );
        }

        const lines = block.split("\n");
        const elements: React.ReactNode[] = [];
        let listItems: string[] = [];
        let listOrdered = false;

        const flushList = (keySuffix: number) => {
          if (listItems.length === 0) return;
          const Tag = listOrdered ? "ol" : "ul";
          elements.push(
            <Tag
              key={`list-${bIdx}-${keySuffix}`}
              className={
                listOrdered
                  ? "list-decimal space-y-1 pl-5"
                  : "list-disc space-y-1 pl-5"
              }
            >
              {listItems.map((li, i) => (
                <li key={i}>{renderInline(li)}</li>
              ))}
            </Tag>
          );
          listItems = [];
        };

        lines.forEach((rawLine, lIdx) => {
          const line = rawLine.trimEnd();
          const trimmed = line.trim();

          if (!trimmed) {
            flushList(lIdx);
            return;
          }

          if (/^[-*•]\s+/.test(trimmed)) {
            if (listItems.length > 0 && listOrdered) flushList(lIdx);
            listOrdered = false;
            listItems.push(trimmed.replace(/^[-*•]\s+/, ""));
            return;
          }

          if (/^\d+\.\s+/.test(trimmed)) {
            if (listItems.length > 0 && !listOrdered) flushList(lIdx);
            listOrdered = true;
            listItems.push(trimmed.replace(/^\d+\.\s+/, ""));
            return;
          }

          flushList(lIdx);

          if (trimmed.startsWith("### ")) {
            elements.push(
              <h4
                key={`h4-${bIdx}-${lIdx}`}
                className="pt-1 text-sm font-bold text-foreground"
              >
                {renderInline(trimmed.slice(4))}
              </h4>
            );
          } else if (trimmed.startsWith("## ")) {
            elements.push(
              <h3
                key={`h3-${bIdx}-${lIdx}`}
                className="pt-1 text-base font-bold text-foreground"
              >
                {renderInline(trimmed.slice(3))}
              </h3>
            );
          } else if (trimmed.startsWith("# ")) {
            elements.push(
              <h3
                key={`h1-${bIdx}-${lIdx}`}
                className="pt-1 text-base font-bold text-foreground"
              >
                {renderInline(trimmed.slice(2))}
              </h3>
            );
          } else {
            elements.push(
              <p key={`p-${bIdx}-${lIdx}`}>{renderInline(trimmed)}</p>
            );
          }
        });

        flushList(lines.length);
        return <React.Fragment key={bIdx}>{elements}</React.Fragment>;
      })}
    </div>
  );
}

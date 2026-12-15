import React from 'react';
import katex from 'katex';
import { formatFormulaSymbols } from '../utils/mathFormat';

interface MarkdownTextProps {
  text: string;
  className?: string;
  inverted?: boolean;
}

function renderKatexHtml(expr: string, displayMode: boolean): string | null {
  try {
    return katex.renderToString(expr.trim(), {
      displayMode,
      throwOnError: false,
      strict: false,
      output: 'html',
    });
  } catch {
    return null;
  }
}

function renderInline(line: string, keyPrefix: string, inverted: boolean): React.ReactNode[] {
  // Parse $$display$$, $inline$, **bold**, `code`, and *italic* cleanly
  const nodes: React.ReactNode[] = [];
  const tokenRegex = /(\$\$[^$]+\$\$|\$[^$\n]+\$|\*\*[^*]+\*\*|`[^`]+`|\*[^*\n]+\*)/g;
  let lastIdx = 0;
  let match: RegExpExecArray | null;
  let tokenIdx = 0;

  while ((match = tokenRegex.exec(line)) !== null) {
    if (match.index > lastIdx) {
      nodes.push(line.slice(lastIdx, match.index));
    }

    const token = match[0];
    if (token.startsWith('$$') && token.endsWith('$$')) {
      const inner = token.slice(2, -2);
      const html = renderKatexHtml(inner, true);
      if (html) {
        nodes.push(
          <span
            key={`${keyPrefix}-dm-${tokenIdx}`}
            className="my-1.5 block overflow-x-auto py-0.5 text-center"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        nodes.push(inner);
      }
    } else if (token.startsWith('$') && token.endsWith('$')) {
      const inner = token.slice(1, -1);
      const html = renderKatexHtml(inner, false);
      if (html) {
        nodes.push(
          <span
            key={`${keyPrefix}-im-${tokenIdx}`}
            className="inline-block align-baseline"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
      } else {
        nodes.push(inner);
      }
    } else if (token.startsWith('**') && token.endsWith('**')) {
      const inner = token.slice(2, -2).trim();
      nodes.push(
        <strong
          key={`${keyPrefix}-b-${tokenIdx}`}
          className={
            inverted
              ? 'font-bold underline decoration-current/40 underline-offset-2'
              : 'font-bold text-[#181715] dark:text-[#FFFFFF]'
          }
        >
          {inner}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      nodes.push(
        <code
          key={`${keyPrefix}-c-${tokenIdx}`}
          className={
            inverted
              ? 'rounded-md bg-black/15 px-1.5 py-0.5 font-mono text-[11px] dark:bg-black/15'
              : 'rounded-md border border-[#1E1C19]/12 bg-[#EDE8DF]/70 px-1.5 py-0.5 font-mono text-[11px] text-[#181715] dark:border-[#DCD3C4]/14 dark:bg-[#191714] dark:text-[#F3EFE7]'
          }
        >
          {inner}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = token.slice(1, -1).trim();
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx}`} className="italic">
          {inner}
        </em>
      );
    }

    tokenIdx++;
    lastIdx = match.index + token.length;
  }

  if (lastIdx < line.length) {
    const tail = line.slice(lastIdx).replace(/\*\*/g, '');
    if (tail) nodes.push(tail);
  }

  return nodes.map((node) =>
    typeof node === 'string' ? node.replace(/\*\*/g, '') : node
  );
}

function normalizeMarkdownText(text: string): string {
  // Keep $...$ / $$...$$ math blocks for KaTeX; fix caret powers (2^2 -> 2²) everywhere else.
  const parts = (text || '').split(/(\$\$[^$]+\$\$|\$[^$\n]+\$)/g);
  return parts
    .map((part, idx) => (idx % 2 === 1 ? part : formatFormulaSymbols(part)))
    .join('');
}

export const MarkdownText: React.FC<MarkdownTextProps> = ({
  text,
  className = '',
  inverted = false,
}) => {
  const lines = normalizeMarkdownText(text || '').replace(/\r\n/g, '\n').split('\n');
  const blocks: React.ReactNode[] = [];
  let i = 0;

  while (i < lines.length) {
    const rawLine = lines[i];
    const trimmed = rawLine.trim();

    if (!trimmed) {
      i++;
      continue;
    }

    // Standalone display LaTeX block ($$...$$)
    if (trimmed.startsWith('$$') && trimmed.endsWith('$$') && trimmed.length > 4) {
      const html = renderKatexHtml(trimmed.slice(2, -2), true);
      if (html) {
        blocks.push(
          <div
            key={`katex-${i}`}
            className="overflow-x-auto py-1 text-center"
            dangerouslySetInnerHTML={{ __html: html }}
          />
        );
        i++;
        continue;
      }
    }

    // Fenced code/formula block
    if (trimmed.startsWith('```')) {
      const codeLines: string[] = [];
      i++;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i++;
      }
      i++;
      blocks.push(
        <pre
          key={`pre-${i}`}
          className={
            inverted
              ? 'overflow-x-auto rounded-xl bg-black/20 p-2.5 font-mono text-[11px] leading-relaxed'
              : 'overflow-x-auto rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/65 p-2.5 font-mono text-[11px] leading-relaxed text-[#181715] dark:border-[#DCD3C4]/14 dark:bg-[#0D0C0B] dark:text-[#EAE3D7]'
          }
        >
          <code>{codeLines.join('\n')}</code>
        </pre>
      );
      continue;
    }

    // Headings (#, ##, ###, ####)
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      const level = headingMatch[1].length;
      const content = headingMatch[2];
      const sizeClass =
        level === 1
          ? 'text-base font-bold pt-1.5'
          : level === 2
          ? 'text-[15px] font-bold pt-1.5'
          : level === 3
          ? 'text-[13.5px] font-semibold pt-1'
          : 'text-xs font-semibold pt-0.5';
      blocks.push(
        <p
          key={`h-${i}`}
          className={`font-display tracking-tight ${sizeClass} ${
            inverted ? '' : 'text-[#181715] dark:text-[#F5F1EA]'
          }`}
        >
          {renderInline(content, `h-${i}`, inverted)}
        </p>
      );
      i++;
      continue;
    }

    // Unordered bullet list (- or * or •)
    if (/^[-*•]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*•]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*•]\s+/, ''));
        i++;
      }
      blocks.push(
        <ul key={`ul-${i}`} className="space-y-1.5 pl-1">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span
                aria-hidden="true"
                className={`mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full ${
                  inverted ? 'bg-current opacity-80' : 'bg-[#5C5447] dark:bg-[#BFB4A0]'
                }`}
              />
              <span className="min-w-0 flex-1">
                {renderInline(item, `ul-${i}-${idx}`, inverted)}
              </span>
            </li>
          ))}
        </ul>
      );
      continue;
    }

    // Numbered list (1. 2. ...)
    if (/^\d+[.)]\s+/.test(trimmed)) {
      const items: { num: string; body: string }[] = [];
      while (i < lines.length) {
        const m = lines[i].trim().match(/^(\d+)[.)]\s+(.+)$/);
        if (!m) break;
        items.push({ num: m[1], body: m[2] });
        i++;
      }
      blocks.push(
        <ol key={`ol-${i}`} className="space-y-1.5 pl-0.5">
          {items.map((item, idx) => (
            <li key={idx} className="flex items-start gap-2 leading-relaxed">
              <span
                className={`font-mono text-[11px] font-semibold tabular-nums shrink-0 pt-0.5 ${
                  inverted ? 'opacity-80' : 'text-[#6B6254] dark:text-[#BFB4A0]'
                }`}
              >
                {item.num}.
              </span>
              <span className="min-w-0 flex-1">
                {renderInline(item.body, `ol-${i}-${idx}`, inverted)}
              </span>
            </li>
          ))}
        </ol>
      );
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteText = trimmed.replace(/^>\s?/, '');
      blocks.push(
        <div
          key={`q-${i}`}
          className="rounded-xl border border-[#1E1C19]/12 bg-[#EDE8DF]/55 px-3 py-2 text-xs italic dark:border-[#DCD3C4]/14 dark:bg-[#191714]/70"
        >
          {renderInline(quoteText, `q-${i}`, inverted)}
        </div>
      );
      i++;
      continue;
    }

    // Regular paragraph
    blocks.push(
      <p key={`p-${i}`} className="leading-relaxed">
        {renderInline(trimmed, `p-${i}`, inverted)}
      </p>
    );
    i++;
  }

  return <div className={`space-y-2 ${className}`}>{blocks}</div>;
};

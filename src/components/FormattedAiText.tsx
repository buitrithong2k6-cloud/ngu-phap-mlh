import { Fragment, type ReactNode } from 'react';

interface FormattedAiTextProps {
  content: string;
  className?: string;
}

type TextBlock =
  | { type: 'heading'; text: string }
  | { type: 'ul'; items: string[] }
  | { type: 'ol'; items: string[] }
  | { type: 'paragraph'; lines: string[] };

const INLINE_TOKEN_REGEX =
  /(\*\*\*[^*\n]+?\*\*\*|\*\*[^*\n]+?\*\*|__[^_\n]+?__|`[^`\n]+?`|\*(?!\s)[^*\n]+?(?<!\s)\*)/g;

function cleanResidualMarkers(raw: string): string {
  return raw.replace(/\*\*/g, '').replace(/^#{1,6}\s+/, '');
}

function renderInlineFormatting(text: string, keyPrefix: string): ReactNode[] {
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let tokenIdx = 0;

  INLINE_TOKEN_REGEX.lastIndex = 0;
  let match = INLINE_TOKEN_REGEX.exec(text);

  while (match !== null) {
    if (match.index > lastIndex) {
      const plain = cleanResidualMarkers(text.slice(lastIndex, match.index));
      if (plain.length > 0) {
        nodes.push(<Fragment key={`${keyPrefix}-t-${tokenIdx++}`}>{plain}</Fragment>);
      }
    }

    const token = match[0];
    if (token.startsWith('***') && token.endsWith('***')) {
      const inner = cleanResidualMarkers(token.slice(3, -3));
      nodes.push(
        <strong
          key={`${keyPrefix}-bi-${tokenIdx++}`}
          className="font-semibold italic text-slate-900"
        >
          {inner}
        </strong>
      );
    } else if (
      (token.startsWith('**') && token.endsWith('**')) ||
      (token.startsWith('__') && token.endsWith('__'))
    ) {
      const inner = cleanResidualMarkers(token.slice(2, -2));
      nodes.push(
        <strong key={`${keyPrefix}-b-${tokenIdx++}`} className="font-semibold text-slate-900">
          {inner}
        </strong>
      );
    } else if (token.startsWith('`') && token.endsWith('`')) {
      const inner = token.slice(1, -1);
      nodes.push(
        <code
          key={`${keyPrefix}-c-${tokenIdx++}`}
          className="font-mono text-[13px] bg-slate-100 text-slate-900 px-1.5 py-0.5 rounded"
        >
          {inner}
        </code>
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      const inner = cleanResidualMarkers(token.slice(1, -1));
      nodes.push(
        <em key={`${keyPrefix}-i-${tokenIdx++}`} className="italic text-slate-800">
          {inner}
        </em>
      );
    }

    lastIndex = match.index + token.length;
    match = INLINE_TOKEN_REGEX.exec(text);
  }

  if (lastIndex < text.length) {
    const remaining = cleanResidualMarkers(text.slice(lastIndex));
    if (remaining.length > 0) {
      nodes.push(<Fragment key={`${keyPrefix}-e-${tokenIdx++}`}>{remaining}</Fragment>);
    }
  }

  return nodes;
}

function sanitizeLatexContent(raw: string): string {
  return raw
    .replace(/\\longrightarrow(?![a-zA-Z])/g, '→')
    .replace(/\\rightarrow(?![a-zA-Z])/g, '→')
    .replace(/\\to(?![a-zA-Z])/g, '→')
    .replace(/\\Longrightarrow(?![a-zA-Z])/g, '⇒')
    .replace(/\\Rightarrow(?![a-zA-Z])/g, '⇒')
    .replace(/\\implies(?![a-zA-Z])/g, '⇒')
    .replace(/\bV_\{ing\}/gi, 'V-ing')
    .replace(/\bV_\{ed\}/gi, 'V-ed')
    .replace(/\bV_ing\b/gi, 'V-ing')
    .replace(/\bV_ed\b/gi, 'V-ed')
    .replace(/\bV_\{([0-9]+)\}/g, 'V$1')
    .replace(/\bV_([0-9]+)\b/g, 'V$1')
    .replace(/\bV_\{([a-zA-Z-]+)\}/g, 'V-$1')
    .replace(/\$\$/g, '')
    .replace(/\$/g, '');
}

function parseBlocks(rawContent: string): TextBlock[] {
  const normalized = sanitizeLatexContent(rawContent).replace(/\r\n?/g, '\n');
  const rawLines = normalized.split('\n');
  const blocks: TextBlock[] = [];

  for (const rawLine of rawLines) {
    const trimmed = rawLine.trim();

    if (trimmed.length === 0) {
      continue;
    }

    // Horizontal rules like --- or ***
    if (/^[-*_]{3,}$/.test(trimmed)) {
      continue;
    }

    // Headings: ### Title, ## Title, # Title
    const headingMatch = trimmed.match(/^#{1,6}\s+(.+)$/);
    if (headingMatch) {
      blocks.push({
        type: 'heading',
        text: headingMatch[1].trim(),
      });
      continue;
    }

    // Bullet list items: * item, - item, + item, • item
    const bulletMatch = rawLine.match(/^\s*(?:\*|-|\+|•)\s+(.+)$/);
    if (bulletMatch) {
      const itemText = bulletMatch[1].trim();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'ul') {
        prev.items.push(itemText);
      } else {
        blocks.push({ type: 'ul', items: [itemText] });
      }
      continue;
    }

    // Ordered list items: 1. item or 1) item
    const orderedMatch = rawLine.match(/^\s*\d+[.)]\s+(.+)$/);
    if (orderedMatch) {
      const itemText = orderedMatch[1].trim();
      const prev = blocks[blocks.length - 1];
      if (prev && prev.type === 'ol') {
        prev.items.push(itemText);
      } else {
        blocks.push({ type: 'ol', items: [itemText] });
      }
      continue;
    }

    // Regular paragraph line (separate into paragraphs when blank lines exist)
    blocks.push({ type: 'paragraph', lines: [trimmed] });
  }

  return blocks;
}

export default function FormattedAiText({ content, className = '' }: FormattedAiTextProps) {
  const blocks = parseBlocks(content);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className={`text-sm leading-relaxed text-slate-800 ${className}`.trim()}>
      {blocks.map((block, idx) => {
        const blockKey = `blk-${idx}`;

        if (block.type === 'heading') {
          return (
            <h4
              key={blockKey}
              className="font-semibold text-slate-900 mt-3 mb-1.5 first:mt-0 text-sm leading-snug"
            >
              {renderInlineFormatting(block.text, blockKey)}
            </h4>
          );
        }

        if (block.type === 'ul') {
          return (
            <ul
              key={blockKey}
              className="list-disc pl-5 my-1.5 space-y-1.5 text-slate-800 marker:text-slate-400"
            >
              {block.items.map((item, itemIdx) => (
                <li key={`${blockKey}-li-${itemIdx}`} className="leading-relaxed">
                  {renderInlineFormatting(item, `${blockKey}-li-${itemIdx}`)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.type === 'ol') {
          return (
            <ol
              key={blockKey}
              className="list-decimal pl-5 my-1.5 space-y-1.5 text-slate-800 marker:text-slate-500 marker:font-semibold"
            >
              {block.items.map((item, itemIdx) => (
                <li key={`${blockKey}-oli-${itemIdx}`} className="leading-relaxed">
                  {renderInlineFormatting(item, `${blockKey}-oli-${itemIdx}`)}
                </li>
              ))}
            </ol>
          );
        }

        return (
          <p key={blockKey} className="my-1.5 first:mt-0 last:mb-0 leading-relaxed">
            {block.lines.map((line, lineIdx) => (
              <Fragment key={`${blockKey}-p-${lineIdx}`}>
                {lineIdx > 0 && <br />}
                {renderInlineFormatting(line, `${blockKey}-p-${lineIdx}`)}
              </Fragment>
            ))}
          </p>
        );
      })}
    </div>
  );
}

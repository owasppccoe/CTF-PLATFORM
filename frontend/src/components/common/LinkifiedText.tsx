import React from 'react';
import { ExternalLink } from 'lucide-react';

interface Props {
  text: string;
  className?: string;
  style?: React.CSSProperties;
}

/**
 * Component that auto-detects URLs (https://, http://, www., drive.google.com, etc.)
 * in plain text strings and renders them as safe, clickable, beautifully styled external links.
 */
export default function LinkifiedText({ text, className, style }: Props) {
  if (!text) return null;

  // Match URLs starting with http://, https://, www., or common top-level domain patterns
  const urlPattern =
    /((?:https?:\/\/|www\.)[^\s<]+|[a-zA-Z0-9.-]+\.(?:com|org|net|edu|gov|io|in|co|me|app|dev|xyz|nz|gl|cloud)(?:\/[^\s<]*)?)/gi;

  const elements: React.ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  // Reset regex state
  urlPattern.lastIndex = 0;

  while ((match = urlPattern.exec(text)) !== null) {
    // Add text preceding the link
    if (match.index > lastIndex) {
      elements.push(text.slice(lastIndex, match.index));
    }

    let rawUrl = match[0];
    let trailingPunct = '';

    // Strip trailing punctuation so it remains regular text
    const punctMatch = rawUrl.match(/[.,;:!?)>\]]+$/);
    if (punctMatch) {
      trailingPunct = punctMatch[0];
      rawUrl = rawUrl.slice(0, -trailingPunct.length);
    }

    let href = rawUrl;
    if (!/^https?:\/\//i.test(href)) {
      href = `https://${href}`;
    }

    const key = `link-${match.index}`;

    elements.push(
      <React.Fragment key={key}>
        <a
          href={href}
          target="_blank"
          rel="noopener noreferrer"
          className="cyber-link cursor-target"
          style={{
            color: 'var(--color-cyan, #00e5ff)',
            textDecoration: 'underline',
            textUnderlineOffset: '3px',
            wordBreak: 'break-all',
            overflowWrap: 'anywhere',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '3px',
            cursor: 'pointer',
            fontWeight: 500,
            transition: 'color 0.15s ease, opacity 0.15s ease',
          }}
        >
          <span>{rawUrl}</span>
          <ExternalLink size={12} style={{ flexShrink: 0, opacity: 0.85 }} />
        </a>
        {trailingPunct}
      </React.Fragment>
    );

    lastIndex = match.index + match[0].length;
  }

  // Add trailing text after the last URL
  if (lastIndex < text.length) {
    elements.push(text.slice(lastIndex));
  }

  return (
    <span
      className={className}
      style={{
        whiteSpace: 'pre-wrap',
        wordBreak: 'break-word',
        overflowWrap: 'anywhere',
        ...style,
      }}
    >
      {elements}
    </span>
  );
}

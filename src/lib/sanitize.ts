import DOMPurify from 'dompurify';

function stripControlChars(raw: string): string {
  // eslint-disable-next-line no-control-regex
  return raw.replace(/[\u0000-\u001F\u007F]/g, '').trim();
}

export function isSafeHttpUrl(raw: string): boolean {
  const cleaned = stripControlChars(raw);
  if (!cleaned || cleaned.startsWith('//') || cleaned.startsWith('/\\')) return false;
  try {
    const parsed = new URL(cleaned);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

export function isSafeUrl(raw: string): boolean {
  const cleaned = stripControlChars(raw);
  if (!cleaned || cleaned.startsWith('//') || cleaned.startsWith('/\\')) return false;
  try {
    const base = typeof window !== 'undefined' ? window.location.origin : 'https://closestream.local';
    const parsed = new URL(cleaned, base);
    return (
      parsed.protocol === 'https:' ||
      parsed.protocol === 'http:' ||
      parsed.protocol === 'blob:'
    );
  } catch {
    return false;
  }
}

export function sanitizePlainText(input: string): string {
  return DOMPurify.sanitize(input, { ALLOWED_TAGS: [], ALLOWED_ATTR: [] }).trim();
}

function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export interface CodeBlockSegment {
  type: 'text' | 'code';
  content: string;
  language?: string;
}

/**
 * Splits message text into plain markdown segments and fenced ```lang ... ``` code blocks
 * so UI can render interactive syntax-highlighted blocks with copy buttons.
 */
export function splitCodeBlocks(raw: string): CodeBlockSegment[] {
  const regex = /```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g;
  const segments: CodeBlockSegment[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = regex.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      segments.push({ type: 'text', content: raw.slice(lastIndex, match.index) });
    }
    segments.push({
      type: 'code',
      language: (match[1] || 'text').toLowerCase(),
      content: match[2].replace(/\n$/, ''),
    });
    lastIndex = regex.lastIndex;
  }

  if (lastIndex < raw.length) {
    segments.push({ type: 'text', content: raw.slice(lastIndex) });
  }

  if (segments.length === 0) {
    segments.push({ type: 'text', content: raw });
  }
  return segments;
}

/**
 * Lightweight syntax highlighter for fenced code blocks (escapes HTML first, then highlights keywords/strings/comments/numbers).
 */
export function highlightCodeHtml(code: string): string {
  const nonce = `\u0000CS${code.length}\u0000`;
  let out = escapeHtml(code).replaceAll('\u0000', '');
  const strings: string[] = [];
  out = out.replace(/(&quot;.*?&quot;|&#39;.*?&#39;|`[^`]*`)/g, (m) => {
    const idx = strings.length;
    strings.push(`<span class="text-online">${m}</span>`);
    return `${nonce}STR_${idx}${nonce}`;
  });

  const comments: string[] = [];
  out = out.replace(/(\/\/.*$|#.*$)/gm, (m) => {
    const idx = comments.length;
    comments.push(`<span class="text-muted italic">${m}</span>`);
    return `${nonce}CMT_${idx}${nonce}`;
  });

  out = out.replace(
    /\b(const|let|var|function|return|import|export|from|async|await|if|else|for|while|type|interface|class|new|try|catch|def|print|SELECT|FROM|WHERE)\b/g,
    '<span class="text-magenta font-semibold">$1</span>'
  );
  out = out.replace(/\b(\d+(?:\.\d+)?)\b/g, '<span class="text-amber">$1</span>');

  comments.forEach((html, idx) => {
    out = out.replace(`${nonce}CMT_${idx}${nonce}`, () => html);
  });
  strings.forEach((html, idx) => {
    out = out.replace(`${nonce}STR_${idx}${nonce}`, () => html);
  });

  return DOMPurify.sanitize(out, {
    ALLOWED_TAGS: ['span'],
    ALLOWED_ATTR: ['class'],
  });
}

/**
 * Formats limited safe markdown (inline code, bold, italic, quotes, @mentions, custom :emoji:, links)
 * and sanitizes the resulting HTML strictly through DOMPurify.
 */
export function renderSafeMarkdownHtml(
  raw: string,
  customEmojis?: Array<{ name: string; imageUrl: string }>
): string {
  const nonce = `\u0000MD${raw.length}\u0000`;
  const escaped = escapeHtml(raw.replaceAll('\u0000', ''));

  // Code blocks ```...``` fallback if called directly
  const codeBlocks: string[] = [];
  let working = escaped.replace(/```([a-zA-Z0-9_+-]*)\n?([\s\S]*?)```/g, (_m, _lang: string, code: string) => {
    const idx = codeBlocks.length;
    codeBlocks.push(
      `<pre class="my-1.5 rounded-[6px] bg-base/80 border border-white/[0.07] px-3 py-2 font-mono text-xs text-cream overflow-x-auto"><code>${code.trim()}</code></pre>`
    );
    return `${nonce}CB_${idx}${nonce}`;
  });

  // Inline code `...`
  const inlineCodes: string[] = [];
  working = working.replace(/`([^`\n]+)`/g, (_m, code: string) => {
    const idx = inlineCodes.length;
    inlineCodes.push(
      `<code class="rounded bg-base/80 border border-white/[0.07] px-1.5 py-0.5 font-mono text-[12px] text-amber">${code}</code>`
    );
    return `${nonce}IC_${idx}${nonce}`;
  });

  // Blockquotes (> line)
  working = working.replace(
    /^&gt;\s?(.*)$/gm,
    '<blockquote class="border-l-2 border-amber/70 pl-3 text-secondary italic my-0.5">$1</blockquote>'
  );

  // Bold **text**
  working = working.replace(
    /\*\*([^*\n]+)\*\*/g,
    '<strong class="font-semibold text-cream">$1</strong>'
  );

  // Italic *text*
  working = working.replace(
    /\*([^*\n]+)\*/g,
    '<em class="italic text-cream/95">$1</em>'
  );

  // @mentions
  working = working.replace(
    /(^|\s)(@[a-zA-Z0-9._-]+)/g,
    '$1<span class="rounded-full bg-amber/15 text-amber px-1.5 py-0.5 font-medium">$2</span>'
  );

  // Safe HTTP/HTTPS links (run before custom emoji <img> tags so img src is never corrupted)
  const linkTokens: string[] = [];
  working = working.replace(/https?:\/\/[^\s<]+/g, (url: string) => {
    if (!isSafeHttpUrl(url)) return url;
    const idx = linkTokens.length;
    linkTokens.push(
      `<a href="${url}" target="_blank" rel="noopener noreferrer" class="text-amber underline decoration-amber/40 hover:decoration-amber break-all">${url}</a>`
    );
    return `${nonce}LK_${idx}${nonce}`;
  });

  // Custom server emojis :name:
  if (customEmojis && customEmojis.length > 0) {
    working = working.replace(/:([a-zA-Z0-9_-]{2,32}):/g, (full, name: string) => {
      const found = customEmojis.find((e) => e.name.toLowerCase() === name.toLowerCase());
      if (!found || !isSafeHttpUrl(found.imageUrl)) return full;
      const safeSrc = escapeHtml(found.imageUrl);
      const safeName = escapeHtml(name);
      return `<img src="${safeSrc}" alt=":${safeName}:" title=":${safeName}:" class="inline-block w-5 h-5 align-text-bottom mx-0.5 rounded" />`;
    });
  }

  // Line breaks
  working = working.replace(/\n/g, '<br />');

  // Restore tokens using function replacers to avoid `$` backreference surprises
  linkTokens.forEach((html, idx) => {
    working = working.replace(`${nonce}LK_${idx}${nonce}`, () => html);
  });
  inlineCodes.forEach((html, idx) => {
    working = working.replace(`${nonce}IC_${idx}${nonce}`, () => html);
  });
  codeBlocks.forEach((html, idx) => {
    working = working.replace(`${nonce}CB_${idx}${nonce}`, () => html);
  });

  return DOMPurify.sanitize(working, {
    ALLOWED_TAGS: ['strong', 'em', 'code', 'pre', 'blockquote', 'span', 'a', 'br', 'img'],
    ALLOWED_ATTR: ['class', 'href', 'target', 'rel', 'src', 'alt', 'title'],
  });
}

export function extractFirstUrl(raw: string): string | null {
  const match = raw.match(/https?:\/\/[^\s<>()]+/);
  if (!match) return null;
  return isSafeUrl(match[0]) ? match[0] : null;
}

export function extractYouTubeId(url: string): string | null {
  const match = url.match(
    /(?:youtube\.com\/(?:watch\?v=|embed\/|shorts\/)|youtu\.be\/)([A-Za-z0-9_-]{11})/
  );
  return match ? match[1] : null;
}

const HTML_ESCAPES: Record<string, string> = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };

/** Replies are model output, and messages are user input: neither may become markup. */
function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

const HEADING = /^\s*#{1,6}\s+(.+?)\s*#*\s*$/;
const RULE = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const BULLET = /^\s*[-*•]\s+(.+)$/;
const NUMBERED = /^\s*(\d{1,9})[.)]\s+(.+)$/;
const TABLE_ROW = /^\s*\|(.+)\|\s*$/;
const TABLE_DIVIDER = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;

/** Bold and italic, in text that is already escaped. */
function inline(text: string): string {
  return text
    .replace(/\*\*(?=\S)(.*?\S)\*\*/g, '<strong>$1</strong>')
    .replace(/\*(?=[^\s*])([^*]*[^\s*])\*/g, '<em>$1</em>');
}

/**
 * Turns the Markdown that models usually write (headings, lists, rules, simple tables, bold and
 * italic) into HTML. The text is escaped first, so the only tags in the result are the ones added here.
 */
export function formatReply(content: string): string {
  const blocks: string[] = [];
  let paragraph: string[] = [];
  let items: string[] = [];
  let itemsTag: 'ul' | 'ol' | 'table' = 'ul';

  const flush = () => {
    if (paragraph.length) blocks.push(`<p>${paragraph.join('<br>')}</p>`);
    if (items.length) blocks.push(`<${itemsTag}>${items.join('')}</${itemsTag}>`);
    paragraph = [];
    items = [];
  };
  const addItem = (tag: typeof itemsTag, html: string) => {
    if (paragraph.length || (items.length && itemsTag !== tag)) flush();
    itemsTag = tag;
    items.push(html);
  };

  const lines = escapeHtml(content).split(/\r?\n/);
  lines.forEach((line, index) => {
    let match: RegExpMatchArray | null;
    if (!line.trim()) {
      // A blank line ends a paragraph, but models also leave them between the items of one list
      if (paragraph.length) flush();
    } else if (RULE.test(line)) {
      flush();
      blocks.push('<hr>');
    } else if ((match = line.match(HEADING))) {
      flush();
      blocks.push(`<h4>${inline(match[1])}</h4>`);
    } else if ((match = line.match(BULLET))) {
      addItem('ul', `<li>${inline(match[1])}</li>`);
    } else if ((match = line.match(NUMBERED))) {
      addItem('ol', `<li value="${match[1]}">${inline(match[2])}</li>`);
    } else if (TABLE_DIVIDER.test(line)) {
      // Only marks the row above it as the header
    } else if ((match = line.match(TABLE_ROW))) {
      const cell = TABLE_DIVIDER.test(lines[index + 1] ?? '') ? 'th' : 'td';
      const cells = match[1].split('|').map((text) => `<${cell}>${inline(text.trim())}</${cell}>`);
      addItem('table', `<tr>${cells.join('')}</tr>`);
    } else {
      if (items.length) flush();
      paragraph.push(inline(line.trim()));
    }
  });
  flush();

  // A one-paragraph message needs no block of its own
  const only = blocks.length === 1 ? blocks[0].match(/^<p>(.*)<\/p>$/) : null;
  return only ? only[1] : blocks.join('');
}

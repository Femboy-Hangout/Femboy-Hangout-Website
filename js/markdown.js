/**
 * Safe, lightweight Markdown-to-HTML renderer (zero external dependencies).
 * Supports headings, paragraphs, lists, GFM pipe tables, bold, italic, code, and links.
 */
(function (global) {
  'use strict';

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#39;');
  }

  function sanitizeUrl(url) {
    const trimmed = String(url ?? '').trim();
    if (!trimmed) return '#';
    if (/^(https?:\/\/|mailto:|#|\/|\.{1,2}\/)/i.test(trimmed)) {
      return trimmed;
    }
    // Allow plain relative file/folder links (e.g. tos.html, rules.html#mc, admin/) while blocking schemes like javascript:
    if (/^[a-zA-Z0-9._-]+(\/[a-zA-Z0-9._/#?=&%-]*)?([#?][^\s]*)?$/.test(trimmed)) {
      return trimmed;
    }
    return '#';
  }

  function renderInline(text) {
    let out = escapeHtml(text);

    // Inline code first so formatting inside backticks is preserved
    const codeTokens = [];
    out = out.replace(/`([^`]+)`/g, (_, code) => {
      const idx = codeTokens.length;
      codeTokens.push(`<code>${code}</code>`);
      return `\u0000CODE${idx}\u0000`;
    });

    // Links: [label](url)
    out = out.replace(/\[([^\]]+)\]\(([^)]+)\)/g, (_, label, rawUrl) => {
      const safe = sanitizeUrl(rawUrl.replace(/&amp;/g, '&'));
      const external = /^https?:\/\//i.test(safe);
      const attrs = external ? ' target="_blank" rel="noopener noreferrer"' : '';
      return `<a href="${escapeHtml(safe)}"${attrs}>${label}</a>`;
    });

    // Bold & italic
    out = out.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
    out = out.replace(/(^|[^*])\*([^*]+)\*(?!\*)/g, '$1<em>$2</em>');

    // Restore code tokens
    out = out.replace(/\u0000CODE(\d+)\u0000/g, (_, idx) => codeTokens[Number(idx)]);
    return out;
  }

  function isTableDivider(line) {
    return /^\s*\|?(\s*:?-{3,}:?\s*\|)+\s*:?-{3,}:?\s*\|?\s*$/.test(line);
  }

  function splitTableRow(line) {
    return line
      .trim()
      .replace(/^\|/, '')
      .replace(/\|$/, '')
      .split('|')
      .map((cell) => cell.trim());
  }

  function renderMarkdown(md) {
    const lines = String(md ?? '').replace(/\r\n/g, '\n').split('\n');
    const html = [];
    let i = 0;

    while (i < lines.length) {
      const line = lines[i];
      const trimmed = line.trim();

      if (!trimmed) {
        i++;
        continue;
      }

      // Headings (# through #### — map single # to h2 to keep one h1 per page)
      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        const level = Math.max(2, headingMatch[1].length);
        html.push(`<h${level}>${renderInline(headingMatch[2])}</h${level}>`);
        i++;
        continue;
      }

      // GFM Pipe Table
      if (trimmed.includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1])) {
        const headers = splitTableRow(trimmed);
        i += 2;
        const rows = [];
        while (i < lines.length && lines[i].trim() && lines[i].includes('|')) {
          rows.push(splitTableRow(lines[i]));
          i++;
        }
        const thead = `<thead><tr>${headers.map((h) => `<th scope="col">${renderInline(h)}</th>`).join('')}</tr></thead>`;
        const tbody = `<tbody>${rows
          .map((r) => `<tr>${headers.map((_, ci) => `<td>${renderInline(r[ci] || '')}</td>`).join('')}</tr>`)
          .join('')}</tbody>`;
        html.push(`<div class="table-wrap" tabindex="0" role="region" aria-label="Data table"><table>${thead}${tbody}</table></div>`);
        continue;
      }

      // Unordered list
      if (/^[-*]\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^[-*]\s+/.test(lines[i].trim())) {
          items.push(`<li>${renderInline(lines[i].trim().replace(/^[-*]\s+/, ''))}</li>`);
          i++;
        }
        html.push(`<ul>${items.join('')}</ul>`);
        continue;
      }

      // Ordered list
      if (/^\d+\.\s+/.test(trimmed)) {
        const items = [];
        while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
          items.push(`<li>${renderInline(lines[i].trim().replace(/^\d+\.\s+/, ''))}</li>`);
          i++;
        }
        html.push(`<ol>${items.join('')}</ol>`);
        continue;
      }

      // Paragraph (accumulate contiguous normal lines)
      const paraLines = [];
      while (
        i < lines.length &&
        lines[i].trim() &&
        !/^(#{2,4})\s+/.test(lines[i].trim()) &&
        !/^[-*]\s+/.test(lines[i].trim()) &&
        !/^\d+\.\s+/.test(lines[i].trim()) &&
        !(lines[i].includes('|') && i + 1 < lines.length && isTableDivider(lines[i + 1]))
      ) {
        paraLines.push(lines[i].trim());
        i++;
      }
      html.push(`<p>${renderInline(paraLines.join(' '))}</p>`);
    }

    return html.join('\n');
  }

  global.FHMarkdown = {
    escapeHtml,
    sanitizeUrl,
    renderInline,
    renderMarkdown
  };
})(window);

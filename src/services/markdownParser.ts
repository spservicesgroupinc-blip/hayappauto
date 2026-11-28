import {
  extractConversationArtifacts,
  type ExtractedConversationArtifacts,
} from './artifactExtractor';
import type { SavedDocument } from '../types/operations';

export interface ParsedMarkdownResult {
  html: string;
  pdfUrls: string[];
  supplementPdfUrls: string[];
  sheetUrls: string[];
  draftUrls: string[];
  allDocuments: Omit<SavedDocument, 'id' | 'createdAt' | 'sourceSessionId'>[];
  artifacts: ExtractedConversationArtifacts;
}

export function escapeHtml(raw: unknown): string {
  return String(raw ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function isSafeHttpUrl(url: string): boolean {
  return /^https?:\/\/[^\s"'<>]+$/i.test(url.trim());
}

function formatInline(raw: string): string {
  let s = escapeHtml(raw);
  const tokens: string[] = [];

  // Inline code first so URLs/asterisks inside code stay literal
  s = s.replace(/`([^`]+)`/g, (_, code: string) => {
    const idx = tokens.length;
    tokens.push(`<code>${code}</code>`);
    return `@@TOK_${idx}@@`;
  });

  // Markdown links [label](url)
  s = s.replace(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g, (_, label: string, url: string) => {
    const cleanUrl = url.replace(/[.,;]+$/, '');
    if (!isSafeHttpUrl(cleanUrl)) return label;
    const idx = tokens.length;
    tokens.push(`<a target="_blank" rel="noopener noreferrer" href="${cleanUrl}">${label}</a>`);
    return `@@TOK_${idx}@@`;
  });

  // Raw URLs
  s = s.replace(/(https?:\/\/[^\s<]+)/g, (match: string) => {
    const clean = match.replace(/[.,;!?)\]]+$/, '');
    const suffix = match.slice(clean.length);
    if (!isSafeHttpUrl(clean)) return match;
    const idx = tokens.length;
    tokens.push(`<a target="_blank" rel="noopener noreferrer" href="${clean}">${clean}</a>`);
    return `@@TOK_${idx}@@${suffix}`;
  });

  // Bold and italic
  s = s.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  s = s.replace(/(^|[\s(])\*([^*\n]+)\*(?=[\s.,!?;:)]|$)/g, '$1<em>$2</em>');

  // Restore tokens
  s = s.replace(/@@TOK_(\d+)@@/g, (_, idx: string) => tokens[Number(idx)] ?? '');
  return s;
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|')) return false;
  const cells = trimmed
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

function parseTableRow(line: string): string[] {
  return line
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split('|')
    .map((c) => c.trim());
}

/**
 * Extracts Google Drive PDFs (with fileId & previewUrl), Supplement PDFs,
 * Google Sheets workbooks, and Gmail Draft URLs from any assistant reply.
 */
export function extractDocumentsFromText(
  rawText: string
): Omit<SavedDocument, 'id' | 'createdAt' | 'sourceSessionId'>[] {
  return extractConversationArtifacts(rawText).documents;
}

/**
 * Renders sanitized Markdown (headings, bullet/ordered lists, pipe tables, code blocks,
 * inline code, bold/italic, clickable links) and extracts actionable operational artifacts.
 */
export function renderRichMarkdown(rawText: string): ParsedMarkdownResult {
  const text = String(rawText ?? '');
  const artifacts = extractConversationArtifacts(text);
  const allDocuments = artifacts.documents;

  const pdfUrls: string[] = [];
  const supplementPdfUrls: string[] = [];
  const sheetUrls: string[] = [];
  const draftUrls: string[] = [];

  for (const doc of allDocuments) {
    if (doc.type === 'co_pdf') pdfUrls.push(doc.url);
    else if (doc.type === 'supplement_pdf') supplementPdfUrls.push(doc.url);
    else if (doc.type === 'workbook') sheetUrls.push(doc.url);
    else if (doc.type === 'gmail_draft') draftUrls.push(doc.url);
  }

  const lines = text.split(/\r?\n/);
  const out: string[] = [];
  let inUl = false;
  let inOl = false;
  let inCodeBlock = false;
  let codeLines: string[] = [];

  const closeLists = () => {
    if (inUl) {
      out.push('</ul>');
      inUl = false;
    }
    if (inOl) {
      out.push('</ol>');
      inOl = false;
    }
  };

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    const trimmed = line.trim();

    // Fenced code blocks
    if (trimmed.startsWith('```')) {
      closeLists();
      if (!inCodeBlock) {
        inCodeBlock = true;
        codeLines = [];
      } else {
        out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
        inCodeBlock = false;
        codeLines = [];
      }
      continue;
    }

    if (inCodeBlock) {
      codeLines.push(line);
      continue;
    }

    if (!trimmed) {
      closeLists();
      continue;
    }

    // Markdown pipe tables (header row + separator row)
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1])) {
      closeLists();
      const headers = parseTableRow(trimmed);
      const bodyRows: string[][] = [];
      i += 2; // advance past separator
      while (i < lines.length && lines[i].trim().includes('|') && lines[i].trim().length > 0) {
        bodyRows.push(parseTableRow(lines[i]));
        i++;
      }
      i--; // outer loop will increment

      const thead = `<thead><tr>${headers.map((h) => `<th>${formatInline(h)}</th>`).join('')}</tr></thead>`;
      const tbody =
        bodyRows.length > 0
          ? `<tbody>${bodyRows
              .map(
                (row) =>
                  `<tr>${headers
                    .map((_, colIdx) => `<td>${formatInline(row[colIdx] ?? '')}</td>`)
                    .join('')}</tr>`
              )
              .join('')}</tbody>`
          : '';
      out.push(`<div class="hs-table-wrap"><table>${thead}${tbody}</table></div>`);
      continue;
    }

    // Headings
    const hMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (hMatch) {
      closeLists();
      const level = Math.min(hMatch[1].length, 4);
      out.push(`<h${level}>${formatInline(hMatch[2])}</h${level}>`);
      continue;
    }

    // Unordered list items
    const ulMatch = trimmed.match(/^[-*•]\s+(.+)$/);
    if (ulMatch) {
      if (inOl) {
        out.push('</ol>');
        inOl = false;
      }
      if (!inUl) {
        out.push('<ul>');
        inUl = true;
      }
      out.push(`<li>${formatInline(ulMatch[1])}</li>`);
      continue;
    }

    // Ordered list items
    const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
    if (olMatch) {
      if (inUl) {
        out.push('</ul>');
        inUl = false;
      }
      if (!inOl) {
        out.push('<ol>');
        inOl = true;
      }
      out.push(`<li>${formatInline(olMatch[1])}</li>`);
      continue;
    }

    // Horizontal rule
    if (/^[-*_]{3,}$/.test(trimmed)) {
      closeLists();
      out.push('<hr class="my-3 border-[var(--line)]" />');
      continue;
    }

    closeLists();
    out.push(`<p>${formatInline(trimmed)}</p>`);
  }

  if (inCodeBlock && codeLines.length > 0) {
    out.push(`<pre><code>${escapeHtml(codeLines.join('\n'))}</code></pre>`);
  }
  closeLists();

  return {
    html: out.join(''),
    pdfUrls,
    supplementPdfUrls,
    sheetUrls,
    draftUrls,
    allDocuments,
    artifacts,
  };
}

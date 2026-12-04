import * as pdfjs from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import mammoth from 'mammoth';
import JSZip from 'jszip';

/**
 * Client-side document ingestion. An uploaded PDF / Word / EPUB / text file is parsed
 * once, in the parent's browser, into normalized reading text plus a page count — so the
 * desktop reader and the parent viewer both consume plain text and never parse raw files.
 */
pdfjs.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;

const WORDS_PER_PAGE = 250;

export interface Ingested {
  text: string;
  totalPages: number;
  format: string;
}

const countWords = (s: string): number => s.split(/\s+/).filter(Boolean).length;

function stripHtml(html: string): string {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return doc.body?.textContent ?? '';
}

async function fromPdf(buf: ArrayBuffer): Promise<string> {
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const pages: string[] = [];
  for (let i = 1; i <= pdf.numPages; i += 1) {
    const page = await pdf.getPage(i);
    const content = await page.getTextContent();
    pages.push(content.items.map((it) => ('str' in it ? it.str : '')).join(' '));
  }
  return pages.join('\n\n');
}

async function fromDocx(buf: ArrayBuffer): Promise<string> {
  const result = await mammoth.extractRawText({ arrayBuffer: buf });
  return result.value;
}

async function fromEpub(buf: ArrayBuffer): Promise<string> {
  const zip = await JSZip.loadAsync(buf);
  const names = Object.keys(zip.files).filter((n) => /\.x?html?$/i.test(n)).sort();
  const parts: string[] = [];
  for (const name of names) {
    parts.push(stripHtml(await zip.files[name].async('string')));
  }
  return parts.join('\n\n');
}

/** Parse an uploaded document into normalized reading text + a page count. */
export async function ingest(file: File): Promise<Ingested> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  const buf = await file.arrayBuffer();
  let text: string;
  let format = ext;

  if (ext === 'pdf') text = await fromPdf(buf);
  else if (ext === 'docx') text = await fromDocx(buf);
  else if (ext === 'epub') text = await fromEpub(buf);
  else if (ext === 'html' || ext === 'htm') { text = stripHtml(new TextDecoder().decode(buf)); format = 'html'; }
  else if (ext === 'txt' || ext === 'md' || ext === 'markdown') {
    text = new TextDecoder().decode(buf);
    format = ext === 'markdown' ? 'md' : ext;
  } else {
    throw new Error(`Unsupported file type ".${ext}". Use PDF, Word (.docx), EPUB, TXT, or Markdown.`);
  }

  text = text.replace(/\r\n/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim();
  if (!text) throw new Error('No readable text could be extracted from this file.');

  const totalPages = Math.max(1, Math.ceil(countWords(text) / WORDS_PER_PAGE));
  return { text, totalPages, format };
}

export interface FileMeta { title?: string; author?: string }

const cleanMeta = (s?: string | null): string | undefined => {
  const t = (s ?? '').replace(/\s+/g, ' ').trim();
  return t ? t : undefined;
};

async function epubMeta(buf: ArrayBuffer): Promise<FileMeta> {
  const zip = await JSZip.loadAsync(buf);
  let opfPath: string | undefined;
  const container = zip.file('META-INF/container.xml');
  if (container) {
    const xml = new DOMParser().parseFromString(await container.async('string'), 'application/xml');
    opfPath = xml.querySelector('rootfile')?.getAttribute('full-path') ?? undefined;
  }
  if (!opfPath) opfPath = Object.keys(zip.files).find((n) => n.toLowerCase().endsWith('.opf'));
  const opf = opfPath ? await zip.file(opfPath)?.async('string') : undefined;
  if (!opf) return {};
  const doc = new DOMParser().parseFromString(opf, 'application/xml');
  return {
    title: cleanMeta(doc.getElementsByTagName('dc:title')[0]?.textContent),
    author: cleanMeta(doc.getElementsByTagName('dc:creator')[0]?.textContent),
  };
}

async function pdfMeta(buf: ArrayBuffer): Promise<FileMeta> {
  const pdf = await pdfjs.getDocument({ data: buf }).promise;
  const info = (await pdf.getMetadata()).info as { Title?: string; Author?: string } | undefined;
  return { title: cleanMeta(info?.Title), author: cleanMeta(info?.Author) };
}

async function docxMeta(buf: ArrayBuffer): Promise<FileMeta> {
  const zip = await JSZip.loadAsync(buf);
  const core = await zip.file('docProps/core.xml')?.async('string');
  if (!core) return {};
  const doc = new DOMParser().parseFromString(core, 'application/xml');
  return {
    title: cleanMeta(doc.getElementsByTagName('dc:title')[0]?.textContent),
    author: cleanMeta(doc.getElementsByTagName('dc:creator')[0]?.textContent),
  };
}

function htmlMeta(html: string): FileMeta {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  return {
    title: cleanMeta(doc.title),
    author: cleanMeta(doc.querySelector('meta[name="author"]')?.getAttribute('content')),
  };
}

/**
 * Best-effort title/author from an uploaded file's embedded metadata, for pre-filling the
 * Add-a-Book form. Reliable for EPUB; partial for PDF/DOCX/HTML; absent for TXT/MD. Never
 * throws — returns {} when nothing usable is found, so the caller falls back to manual input.
 */
export async function extractMeta(file: File): Promise<FileMeta> {
  const ext = (file.name.split('.').pop() ?? '').toLowerCase();
  try {
    const buf = await file.arrayBuffer();
    if (ext === 'epub') return await epubMeta(buf);
    if (ext === 'pdf') return await pdfMeta(buf);
    if (ext === 'docx') return await docxMeta(buf);
    if (ext === 'html' || ext === 'htm') return htmlMeta(new TextDecoder().decode(buf));
  } catch {
    /* best-effort only */
  }
  return {};
}

const COVER_COLORS = ['#1F8FA8', '#E86FB3', '#2347A8', '#5B8E7D', '#7A9E3B', '#3B3B7A', '#B5651D', '#4A3F3F'];
const COVER_ACCENTS = ['#D7263D', '#F7D046', '#F4E285', '#FFFBEA', '#EDB4E8'];
const COVER_MOTIFS = ['hat', 'notebook', 'planet', 'plain'] as const;

/** Deterministic cover styling from the title (no cover images are uploaded). */
export function generateCover(seed: string): {
  color: string;
  accent: string;
  motif: (typeof COVER_MOTIFS)[number];
} {
  let h = 0;
  for (let i = 0; i < seed.length; i += 1) h = (h * 31 + seed.charCodeAt(i)) >>> 0;
  return {
    color: COVER_COLORS[h % COVER_COLORS.length],
    accent: COVER_ACCENTS[h % COVER_ACCENTS.length],
    motif: COVER_MOTIFS[h % COVER_MOTIFS.length],
  };
}

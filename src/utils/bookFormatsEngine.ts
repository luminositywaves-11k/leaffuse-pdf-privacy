// src/utils/bookFormatsEngine.ts
// Comprehensive Universal Book & Document Reader Format Engine for LeafFuse Pro's Book Reader Tab.
// Supports 71 e-book, PDF, comic, Word, OpenDocument, FictionBook, Kindle/MOBI, RTF, XPS,
// Markdown, Web Archive, and LaTeX formats with full inline picture/illustration rendering
// and 100% offline, XSS-safe structured block parsing.

import JSZip from 'jszip';
import * as pdfjsLib from 'pdfjs-dist';
import pdfWorkerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';
import { createPolyfilledPdfWorker, getSharedPdfProxy } from './pdfPolyfills';
import {
  decodeTiffToPngPages,
  parseAbiWordXml,
  parseAcsmFulfillmentXml,
  parseEmlEmail,
  parseIcsCalendar,
  parseLrsBookXml,
  parseOpmlOutline,
  parseOutlookMsgBuffer,
  parsePmlMarkup,
  parsePostScriptText,
  parseSubtitleTranscript,
  parseVcfContacts,
} from './extendedFormatParsers';
import { parsePresentationFile, parseSpreadsheetFile } from './documentEngine';

try {
  if (typeof pdfWorkerUrl === 'string' && pdfWorkerUrl.length > 0) {
    pdfjsLib.GlobalWorkerOptions.workerSrc = pdfWorkerUrl;
  }
} catch {}

export type BookContentBlock =
  | { type: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { type: 'paragraph'; text: string }
  | { type: 'blockquote'; text: string }
  | { type: 'list'; ordered: boolean; items: string[] }
  | { type: 'code'; text: string }
  | { type: 'table'; rows: string[][] }
  | { type: 'hr' }
  | { type: 'image'; src: string; alt?: string; caption?: string; assetKey?: string };

export interface ParsedBookChapter {
  id: string;
  title: string;
  content: string;
  blocks: BookContentBlock[];
  htmlContent?: string;
  imageUrls?: string[];
  pageNumber: number;
}

export interface ParsedBookDocument {
  title: string;
  author: string;
  format: string;
  extension: string;
  coverUrl?: string;
  totalImages: number;
  chapters: ParsedBookChapter[];
  fullText: string;
  metadata: Record<string, string>;
  resolveAssetUrl?: (assetKey: string) => Promise<string | null>;
  dispose?: () => void;
}

export interface SupportedReaderFormat {
  ext: string;
  label: string;
  category:
    | 'E-Books & Reflowable'
    | 'Kindle & Amazon'
    | 'Comics & Manga'
    | 'Fiction & Structured XML'
    | 'Word & Rich Text'
    | 'Office Decks & Sheets'
    | 'Email, Calendar & Subtitles'
    | 'Plain Text, Markdown & Notes'
    | 'Web & Markup'
    | 'LaTeX & Academic';
  mimeTypes: string[];
}

export const UNIVERSAL_READER_FORMATS: SupportedReaderFormat[] = [
  // E-Books & Reflowable
  { ext: '.pdf', label: 'Adobe PDF Document', category: 'E-Books & Reflowable', mimeTypes: ['application/pdf'] },
  { ext: '.epub', label: 'EPUB (Open eBook Standard 2/3)', category: 'E-Books & Reflowable', mimeTypes: ['application/epub+zip'] },
  { ext: '.kepub', label: 'Kobo EPUB (KEPUB / .kepub.epub)', category: 'E-Books & Reflowable', mimeTypes: ['application/epub+zip'] },
  { ext: '.ibooks', label: 'Apple iBooks Package', category: 'E-Books & Reflowable', mimeTypes: ['application/x-ibooks+zip'] },
  { ext: '.acsm', label: 'Adobe Content Server Link (ACSM)', category: 'E-Books & Reflowable', mimeTypes: ['application/vnd.adobe.adept+xml'] },
  { ext: '.lit', label: 'Microsoft Reader LIT', category: 'E-Books & Reflowable', mimeTypes: ['application/x-ms-reader'] },
  { ext: '.lrf', label: 'Sony Broadband eBook (LRF)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-sony-bbeb'] },
  { ext: '.lrx', label: 'Sony Encrypted eBook (LRX)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-sony-bbeb'] },
  { ext: '.lrs', label: 'Sony BBeB XML Source (LRS)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-sony-bbeb+xml'] },
  { ext: '.pdb', label: 'PalmDOC / eReader PDB', category: 'E-Books & Reflowable', mimeTypes: ['application/vnd.palm', 'application/x-aportisdoc'] },
  { ext: '.prc', label: 'Mobipocket / Palm PRC', category: 'E-Books & Reflowable', mimeTypes: ['application/x-mobipocket-ebook'] },
  { ext: '.pml', label: 'Palm Markup Language (PML)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-pml'] },
  { ext: '.pmlz', label: 'Zipped Palm Markup Book (PMLZ)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-pmlz'] },
  { ext: '.rb', label: 'RocketBook eBook (RB)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-rocketbook'] },
  { ext: '.snb', label: 'Shanda Bambook eBook (SNB)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-snb'] },
  { ext: '.imp', label: 'eBookwise / SoftBook IMP', category: 'E-Books & Reflowable', mimeTypes: ['application/x-ebookwise'] },
  { ext: '.tr2', label: 'TomeRaider 2 eBook (TR2)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-tomeraider'] },
  { ext: '.tr3', label: 'TomeRaider 3 eBook (TR3)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-tomeraider'] },
  { ext: '.dnl', label: 'DNAML eBook (DNL)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-dnl'] },
  { ext: '.zvr', label: 'ZVR eBook Archive (ZVR)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-zvr'] },
  { ext: '.han', label: 'Hanlin eBook (HAN)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-hanlin'] },
  { ext: '.bkk', label: 'BookBuddi eBook (BKK)', category: 'E-Books & Reflowable', mimeTypes: ['application/x-bookbuddi'] },
  { ext: '.tcr', label: 'Psion Series 3 TCR eBook', category: 'E-Books & Reflowable', mimeTypes: ['application/x-psion-tcr'] },
  { ext: '.oeb', label: 'Open eBook Publication (OEB)', category: 'E-Books & Reflowable', mimeTypes: ['text/x-oeb1-document'] },
  { ext: '.opf', label: 'Open Packaging Format (OPF)', category: 'E-Books & Reflowable', mimeTypes: ['application/oebps-package+xml'] },
  { ext: '.djvu', label: 'DjVu Scanned Document / Book', category: 'E-Books & Reflowable', mimeTypes: ['image/vnd.djvu', 'image/x-djvu'] },
  { ext: '.djv', label: 'DjVu Book Archive (.djv)', category: 'E-Books & Reflowable', mimeTypes: ['image/vnd.djvu'] },
  { ext: '.tif', label: 'Multi-Page Scanned TIFF Book (.tif)', category: 'E-Books & Reflowable', mimeTypes: ['image/tiff'] },
  { ext: '.tiff', label: 'Multi-Page Scanned TIFF Book (.tiff)', category: 'E-Books & Reflowable', mimeTypes: ['image/tiff'] },
  { ext: '.xps', label: 'OpenXPS / Microsoft XPS Document', category: 'E-Books & Reflowable', mimeTypes: ['application/oxps', 'application/vnd.ms-xpsdocument'] },
  { ext: '.oxps', label: 'Open XML Paper Specification', category: 'E-Books & Reflowable', mimeTypes: ['application/oxps'] },
  { ext: '.chm', label: 'Compiled HTML Help Book (CHM)', category: 'E-Books & Reflowable', mimeTypes: ['application/vnd.ms-htmlhelp'] },
  { ext: '.hlp', label: 'Windows Help Book (HLP)', category: 'E-Books & Reflowable', mimeTypes: ['application/winhlp'] },

  // Kindle & Amazon
  { ext: '.mobi', label: 'Mobipocket / Kindle MOBI', category: 'Kindle & Amazon', mimeTypes: ['application/x-mobipocket-ebook'] },
  { ext: '.azw', label: 'Amazon Kindle AZW', category: 'Kindle & Amazon', mimeTypes: ['application/vnd.amazon.ebook'] },
  { ext: '.azw1', label: 'Amazon Topaz AZW1', category: 'Kindle & Amazon', mimeTypes: ['application/vnd.amazon.ebook'] },
  { ext: '.azw3', label: 'Amazon Kindle KF8 (AZW3)', category: 'Kindle & Amazon', mimeTypes: ['application/vnd.amazon.mobi8-ebook'] },
  { ext: '.azw4', label: 'Amazon Print Replica AZW4', category: 'Kindle & Amazon', mimeTypes: ['application/vnd.amazon.ebook'] },
  { ext: '.kfx', label: 'Amazon Kindle Format 10 (KFX)', category: 'Kindle & Amazon', mimeTypes: ['application/vnd.amazon.kfx'] },
  { ext: '.tpz', label: 'Amazon Topaz Book (TPZ)', category: 'Kindle & Amazon', mimeTypes: ['application/x-topaz-ebook'] },

  // Comics, Graphic Novels & Manga
  { ext: '.cbz', label: 'Comic Book ZIP Archive (CBZ)', category: 'Comics & Manga', mimeTypes: ['application/vnd.comicbook+zip', 'application/x-cbz'] },
  { ext: '.cbr', label: 'Comic Book RAR Archive (CBR)', category: 'Comics & Manga', mimeTypes: ['application/vnd.comicbook-rar', 'application/x-cbr'] },
  { ext: '.cb7', label: 'Comic Book 7-Zip Archive (CB7)', category: 'Comics & Manga', mimeTypes: ['application/x-cb7'] },
  { ext: '.cbt', label: 'Comic Book TAR Archive (CBT)', category: 'Comics & Manga', mimeTypes: ['application/x-cbt'] },
  { ext: '.cba', label: 'Comic Book ACE Archive (CBA)', category: 'Comics & Manga', mimeTypes: ['application/x-cba'] },
  { ext: '.cbg', label: 'Comic Book Archive (CBG)', category: 'Comics & Manga', mimeTypes: ['application/x-cbg'] },

  // Fiction & Structured XML Books
  { ext: '.fb2', label: 'FictionBook 2.0 (FB2)', category: 'Fiction & Structured XML', mimeTypes: ['application/x-fictionbook+xml', 'text/xml'] },
  { ext: '.fb3', label: 'FictionBook 3.0 Archive (FB3)', category: 'Fiction & Structured XML', mimeTypes: ['application/x-fb3+zip'] },
  { ext: '.fbz', label: 'Zipped FictionBook (FBZ / .fb2.zip)', category: 'Fiction & Structured XML', mimeTypes: ['application/x-zip-compressed-fb2'] },
  { ext: '.xml', label: 'Structured XML / DocBook / TEI', category: 'Fiction & Structured XML', mimeTypes: ['application/xml', 'text/xml'] },
  { ext: '.sgml', label: 'SGML Book Document', category: 'Fiction & Structured XML', mimeTypes: ['text/sgml'] },
  { ext: '.opml', label: 'OPML Structured Outline', category: 'Fiction & Structured XML', mimeTypes: ['text/x-opml+xml'] },

  // Word Processors & Rich Text
  { ext: '.docx', label: 'Microsoft Word OpenXML (DOCX)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.document'] },
  { ext: '.doc', label: 'Microsoft Word Legacy (DOC)', category: 'Word & Rich Text', mimeTypes: ['application/msword'] },
  { ext: '.docm', label: 'Microsoft Word Macro Document (DOCM)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.ms-word.document.macroEnabled.12'] },
  { ext: '.dotx', label: 'Microsoft Word Template (DOTX)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.openxmlformats-officedocument.wordprocessingml.template'] },
  { ext: '.dotm', label: 'Microsoft Word Macro Template (DOTM)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.ms-word.template.macroEnabled.12'] },
  { ext: '.dot', label: 'Microsoft Word Legacy Template (DOT)', category: 'Word & Rich Text', mimeTypes: ['application/msword'] },
  { ext: '.rtf', label: 'Rich Text Format (RTF)', category: 'Word & Rich Text', mimeTypes: ['application/rtf', 'text/rtf'] },
  { ext: '.odt', label: 'OpenDocument Text (ODT)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.oasis.opendocument.text'] },
  { ext: '.ott', label: 'OpenDocument Text Template (OTT)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.oasis.opendocument.text-template'] },
  { ext: '.fodt', label: 'Flat OpenDocument Text (FODT)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.oasis.opendocument.text'] },
  { ext: '.sxw', label: 'StarOffice / OpenOffice 1.x Writer (SXW)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.sun.xml.writer'] },
  { ext: '.pages', label: 'Apple Pages Document', category: 'Word & Rich Text', mimeTypes: ['application/vnd.apple.pages', 'application/x-iwork-pages-sffpages'] },
  { ext: '.wpd', label: 'Corel WordPerfect Document (WPD)', category: 'Word & Rich Text', mimeTypes: ['application/vnd.wordperfect'] },
  { ext: '.wps', label: 'Microsoft Works / WPS Document', category: 'Word & Rich Text', mimeTypes: ['application/vnd.ms-works'] },
  { ext: '.abw', label: 'AbiWord Document (ABW)', category: 'Word & Rich Text', mimeTypes: ['application/x-abiword'] },

  // Office Decks & Spreadsheets
  { ext: '.pptx', label: 'PowerPoint Presentation (PPTX)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.presentation'] },
  { ext: '.ppsx', label: 'PowerPoint Slideshow (PPSX)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.slideshow'] },
  { ext: '.potx', label: 'PowerPoint Template (POTX)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.openxmlformats-officedocument.presentationml.template'] },
  { ext: '.pptm', label: 'PowerPoint Macro Deck (PPTM)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.ms-powerpoint.presentation.macroEnabled.12'] },
  { ext: '.odp', label: 'OpenDocument Presentation (ODP)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.presentation'] },
  { ext: '.otp', label: 'OpenDocument Presentation Template (OTP)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.presentation-template'] },
  { ext: '.fodp', label: 'Flat OpenDocument Presentation (FODP)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.presentation'] },
  { ext: '.sxi', label: 'StarOffice Impress Deck (SXI)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.sun.xml.impress'] },
  { ext: '.key', label: 'Apple Keynote Presentation (KEY)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.apple.keynote'] },
  { ext: '.xlsx', label: 'Excel Workbook (XLSX)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'] },
  { ext: '.xlsm', label: 'Excel Macro Workbook (XLSM)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.ms-excel.sheet.macroEnabled.12'] },
  { ext: '.xlsb', label: 'Excel Binary Workbook (XLSB)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.ms-excel.sheet.binary.macroEnabled.12'] },
  { ext: '.ods', label: 'OpenDocument Spreadsheet (ODS)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.spreadsheet'] },
  { ext: '.ots', label: 'OpenDocument Spreadsheet Template (OTS)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.spreadsheet-template'] },
  { ext: '.fods', label: 'Flat OpenDocument Spreadsheet (FODS)', category: 'Office Decks & Sheets', mimeTypes: ['application/vnd.oasis.opendocument.spreadsheet'] },

  // Email, Calendar, Contacts & Subtitles
  { ext: '.eml', label: 'Email Message Archive (EML)', category: 'Email, Calendar & Subtitles', mimeTypes: ['message/rfc822'] },
  { ext: '.msg', label: 'Microsoft Outlook Email (MSG)', category: 'Email, Calendar & Subtitles', mimeTypes: ['application/vnd.ms-outlook'] },
  { ext: '.ics', label: 'iCalendar Schedule (ICS)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/calendar'] },
  { ext: '.vcs', label: 'vCalendar Schedule (VCS)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/x-vcalendar'] },
  { ext: '.vcf', label: 'vCard Contact File (VCF)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/vcard'] },
  { ext: '.vcard', label: 'vCard Contact File (.vcard)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/vcard'] },
  { ext: '.srt', label: 'SubRip Subtitle Transcript (SRT)', category: 'Email, Calendar & Subtitles', mimeTypes: ['application/x-subrip', 'text/plain'] },
  { ext: '.vtt', label: 'WebVTT Caption Transcript (VTT)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/vtt'] },
  { ext: '.ass', label: 'Advanced SubStation Captions (ASS)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/plain'] },
  { ext: '.ssa', label: 'SubStation Alpha Captions (SSA)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/plain'] },
  { ext: '.sub', label: 'MicroDVD / Subtitle File (SUB)', category: 'Email, Calendar & Subtitles', mimeTypes: ['text/plain'] },

  // Plain Text, Markdown & Notes
  { ext: '.txt', label: 'Plain Text (UTF-8 / ASCII / ANSI)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.text', label: 'Plain Text Document (.text)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.md', label: 'Markdown Document (MD)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/markdown', 'text/x-markdown'] },
  { ext: '.markdown', label: 'Markdown Book (.markdown)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/markdown'] },
  { ext: '.mdx', label: 'MDX Interactive Markdown', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/mdx'] },
  { ext: '.rst', label: 'reStructuredText (RST)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/x-rst'] },
  { ext: '.adoc', label: 'AsciiDoc Book (ADOC)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/asciidoc'] },
  { ext: '.asciidoc', label: 'AsciiDoc Manuscript (.asciidoc)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/asciidoc'] },
  { ext: '.org', label: 'Emacs Org-Mode Document (ORG)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/x-org'] },
  { ext: '.nfo', label: 'ASCII Info / Release Text (NFO)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/x-nfo'] },
  { ext: '.log', label: 'Plain Log / Transcript File (LOG)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.csv', label: 'Comma-Separated Values (CSV)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/csv'] },
  { ext: '.tsv', label: 'Tab-Separated Values (TSV)', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/tab-separated-values'] },
  { ext: '.json', label: 'JSON Structured Transcript / Book', category: 'Plain Text, Markdown & Notes', mimeTypes: ['application/json'] },
  { ext: '.yaml', label: 'YAML Structured Text', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/yaml'] },
  { ext: '.yml', label: 'YML Structured Text', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/yaml'] },
  { ext: '.toml', label: 'TOML Config / Document', category: 'Plain Text, Markdown & Notes', mimeTypes: ['application/toml', 'text/plain'] },
  { ext: '.ini', label: 'INI Settings Document', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.cfg', label: 'CFG Config Document', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.conf', label: 'CONF Config Document', category: 'Plain Text, Markdown & Notes', mimeTypes: ['text/plain'] },
  { ext: '.sql', label: 'SQL Script / Schema', category: 'Plain Text, Markdown & Notes', mimeTypes: ['application/sql', 'text/plain'] },

  // Web & Markup
  { ext: '.html', label: 'HTML Web Book / Article', category: 'Web & Markup', mimeTypes: ['text/html'] },
  { ext: '.htm', label: 'HTM Web Document', category: 'Web & Markup', mimeTypes: ['text/html'] },
  { ext: '.xhtml', label: 'XHTML eBook Chapter', category: 'Web & Markup', mimeTypes: ['application/xhtml+xml'] },
  { ext: '.mhtml', label: 'Web Archive MHTML', category: 'Web & Markup', mimeTypes: ['multipart/related', 'application/x-mimearchive'] },
  { ext: '.mht', label: 'Web Archive MHT', category: 'Web & Markup', mimeTypes: ['message/rfc822'] },
  { ext: '.webarchive', label: 'Safari WebArchive', category: 'Web & Markup', mimeTypes: ['application/x-webarchive'] },

  // LaTeX, PostScript & Academic
  { ext: '.tex', label: 'LaTeX Manuscript (TEX)', category: 'LaTeX & Academic', mimeTypes: ['application/x-tex', 'text/x-tex'] },
  { ext: '.latex', label: 'LaTeX Document (.latex)', category: 'LaTeX & Academic', mimeTypes: ['application/x-latex'] },
  { ext: '.bib', label: 'BibTeX Bibliography (BIB)', category: 'LaTeX & Academic', mimeTypes: ['text/x-bibtex'] },
  { ext: '.ris', label: 'RIS Academic Citation Archive', category: 'LaTeX & Academic', mimeTypes: ['application/x-research-info-systems'] },
  { ext: '.ps', label: 'PostScript Document (PS)', category: 'LaTeX & Academic', mimeTypes: ['application/postscript'] },
  { ext: '.eps', label: 'Encapsulated PostScript (EPS)', category: 'LaTeX & Academic', mimeTypes: ['application/postscript'] },
];

export const READER_ACCEPT_STRING = Array.from(
  new Set([
    ...UNIVERSAL_READER_FORMATS.map((f) => f.ext),
    '.fb2.zip',
    '.kepub.epub',
    ...UNIVERSAL_READER_FORMATS.flatMap((f) => f.mimeTypes),
  ])
).join(',');

// Extensions that should open natively in the Universal Book Reader when uploaded via "Open File" or Library
const EBOOK_PRIORITY_EXTENSIONS = new Set([
  '.epub',
  '.kepub',
  '.ibooks',
  '.acsm',
  '.mobi',
  '.azw',
  '.azw1',
  '.azw3',
  '.azw4',
  '.kfx',
  '.tpz',
  '.prc',
  '.pdb',
  '.pml',
  '.pmlz',
  '.rb',
  '.snb',
  '.imp',
  '.tr2',
  '.tr3',
  '.dnl',
  '.zvr',
  '.han',
  '.bkk',
  '.lit',
  '.lrf',
  '.lrx',
  '.lrs',
  '.tcr',
  '.oeb',
  '.opf',
  '.djvu',
  '.djv',
  '.xps',
  '.oxps',
  '.chm',
  '.hlp',
  '.cbz',
  '.cbr',
  '.cb7',
  '.cbt',
  '.cba',
  '.cbg',
  '.fb2',
  '.fb3',
  '.fbz',
  '.mhtml',
  '.mht',
  '.webarchive',
  '.odt',
  '.ott',
  '.pages',
]);

const EBOOK_COMPRESSED_WRAPPER_REGEX =
  /\.(epub|kepub|ibooks|mobi|azw|azw1|azw3|azw4|prc|pdb|pml|fb2|fb3|cbz|cbr|cbt|xps|oxps|djvu|djv|odt|ott|rb|snb)\.zip$/i;

export function getFileExtension(fileName: string): string {
  const lower = fileName.toLowerCase().trim();
  if (lower.endsWith('.fb2.zip')) return '.fbz';
  if (lower.endsWith('.kepub.epub')) return '.kepub';
  const dotIdx = lower.lastIndexOf('.');
  return dotIdx >= 0 ? lower.slice(dotIdx) : '';
}

export function isSupportedReaderFile(fileName: string): boolean {
  const ext = getFileExtension(fileName);
  return ext === '.zip' || UNIVERSAL_READER_FORMATS.some((f) => f.ext === ext);
}

export function isDedicatedEbookFile(fileName: string): boolean {
  if (EBOOK_COMPRESSED_WRAPPER_REGEX.test(fileName.trim())) return true;
  const ext = getFileExtension(fileName);
  return EBOOK_PRIORITY_EXTENSIONS.has(ext);
}

function isSystemZipNoise(entryPath: string): boolean {
  const base = entryPath.split('/').pop() || '';
  return (
    /^__MACOSX\//i.test(entryPath) ||
    /\/__MACOSX\//i.test(entryPath) ||
    base === '.DS_Store' ||
    base.startsWith('._')
  );
}

export async function zipContainsEbookFile(file: Blob): Promise<boolean> {
  try {
    const zip = await JSZip.loadAsync(await file.arrayBuffer());
    return Object.keys(zip.files).some((name) => {
      if (zip.files[name].dir || isSystemZipNoise(name)) return false;
      const lower = name.toLowerCase();
      return (
        isDedicatedEbookFile(name) ||
        /\.(opf|x?html?)$/i.test(lower) ||
        /META-INF\/container\.xml$/i.test(lower)
      );
    });
  } catch {
    return false;
  }
}

// ============================================================================
// Security, Image MIME Detection & Path Normalization Utilities
// ============================================================================

export function isSafeImageSrc(src: string | undefined | null): boolean {
  if (!src || typeof src !== 'string') return false;
  const trimmed = src.trim();
  if (trimmed.startsWith('blob:')) return true;
  if (/^data:image\/(png|jpeg|jpg|gif|webp|bmp|avif|tiff|x-icon|svg\+xml);base64,[A-Za-z0-9+/=\s]+$/i.test(trimmed)) {
    return true;
  }
  return false;
}

export function detectImageMimeFromBytes(bytes: Uint8Array, fallbackName = ''): string | null {
  if (bytes.length >= 4) {
    // JPEG: FF D8 FF
    if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return 'image/jpeg';
    // PNG: 89 50 4E 47
    if (bytes[0] === 0x89 && bytes[1] === 0x50 && bytes[2] === 0x4e && bytes[3] === 0x47) return 'image/png';
    // GIF: 47 49 46 38
    if (bytes[0] === 0x47 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x38) return 'image/gif';
    // BMP: 42 4D
    if (bytes[0] === 0x42 && bytes[1] === 0x4d) return 'image/bmp';
    // WebP: RIFF....WEBP
    if (
      bytes.length >= 12 &&
      bytes[0] === 0x52 && bytes[1] === 0x49 && bytes[2] === 0x46 && bytes[3] === 0x46 &&
      bytes[8] === 0x57 && bytes[9] === 0x45 && bytes[10] === 0x42 && bytes[11] === 0x50
    ) {
      return 'image/webp';
    }
    // TIFF: II*\0 or MM\0*
    if (
      (bytes[0] === 0x49 && bytes[1] === 0x49 && bytes[2] === 0x2a && bytes[3] === 0x00) ||
      (bytes[0] === 0x4d && bytes[1] === 0x4d && bytes[2] === 0x00 && bytes[3] === 0x2a)
    ) {
      return 'image/tiff';
    }
    // AVIF / HEIC ftyp box
    if (bytes.length >= 12 && bytes[4] === 0x66 && bytes[5] === 0x74 && bytes[6] === 0x79 && bytes[7] === 0x70) {
      const brand = String.fromCharCode(bytes[8], bytes[9], bytes[10], bytes[11]);
      if (brand === 'avif' || brand === 'avis') return 'image/avif';
    }
    // SVG XML check
    const head = new TextDecoder('utf-8', { fatal: false }).decode(bytes.subarray(0, Math.min(256, bytes.length)));
    if (/<svg[\s>]/i.test(head)) return 'image/svg+xml';
  }
  return guessImageMimeByExt(fallbackName);
}

export function guessImageMimeByExt(pathOrName: string): string | null {
  const clean = pathOrName.split('?')[0].split('#')[0].toLowerCase();
  if (clean.endsWith('.jpg') || clean.endsWith('.jpeg') || clean.endsWith('.jfif')) return 'image/jpeg';
  if (clean.endsWith('.png')) return 'image/png';
  if (clean.endsWith('.gif')) return 'image/gif';
  if (clean.endsWith('.webp')) return 'image/webp';
  if (clean.endsWith('.bmp')) return 'image/bmp';
  if (clean.endsWith('.svg') || clean.endsWith('.svgz')) return 'image/svg+xml';
  if (clean.endsWith('.avif')) return 'image/avif';
  if (clean.endsWith('.tif') || clean.endsWith('.tiff')) return 'image/tiff';
  if (clean.endsWith('.ico')) return 'image/x-icon';
  return null;
}

function isImagePath(pathOrName: string): boolean {
  return guessImageMimeByExt(pathOrName) !== null;
}

function normalizePosixPath(pathStr: string): string {
  const parts = pathStr.replace(/\\/g, '/').split('/');
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length > 0) out.pop();
    } else {
      out.push(part);
    }
  }
  return out.join('/');
}

function resolveRelativePath(baseFilePath: string, relativeRef: string): string {
  const stripped = relativeRef.split('#')[0].split('?')[0].trim();
  let decoded = stripped;
  try {
    decoded = decodeURIComponent(stripped);
  } catch {
    decoded = stripped;
  }
  if (decoded.startsWith('/')) {
    return normalizePosixPath(decoded.slice(1));
  }
  const normalizedBase = baseFilePath.replace(/\\/g, '/');
  const slashIdx = normalizedBase.lastIndexOf('/');
  const baseDir = slashIdx >= 0 ? normalizedBase.slice(0, slashIdx + 1) : '';
  return normalizePosixPath(baseDir + decoded);
}

interface ZipLookupIndex {
  exact: Map<string, string>;
  lower: Map<string, string>;
  byBasename: Map<string, string>;
}

function buildZipLookup(entries: string[]): ZipLookupIndex {
  const exact = new Map<string, string>();
  const lower = new Map<string, string>();
  const byBasename = new Map<string, string>();
  for (const entry of entries) {
    const norm = normalizePosixPath(entry);
    exact.set(norm, entry);
    lower.set(norm.toLowerCase(), entry);
    const base = norm.split('/').pop()?.toLowerCase() || '';
    if (base && !byBasename.has(base)) {
      byBasename.set(base, entry);
    }
  }
  return { exact, lower, byBasename };
}

function findZipEntry(
  lookup: ZipLookupIndex,
  baseFilePath: string,
  rawRef: string,
  opfBasePath = ''
): string | null {
  if (!rawRef) return null;
  const cleaned = rawRef.split('#')[0].split('?')[0].trim();
  if (!cleaned) return null;

  let decoded = cleaned;
  try {
    decoded = decodeURIComponent(cleaned);
  } catch {
    decoded = cleaned;
  }

  const candidates = [
    resolveRelativePath(baseFilePath, decoded),
    resolveRelativePath(baseFilePath, cleaned),
    opfBasePath ? resolveRelativePath(opfBasePath, decoded) : '',
    normalizePosixPath(decoded),
    normalizePosixPath(cleaned),
  ].filter(Boolean);

  for (const cand of candidates) {
    const exactMatch = lookup.exact.get(cand);
    if (exactMatch) return exactMatch;
    const lowerMatch = lookup.lower.get(cand.toLowerCase());
    if (lowerMatch) return lowerMatch;
  }

  const baseName = normalizePosixPath(decoded).split('/').pop()?.toLowerCase() || '';
  if (baseName) {
    const baseMatch = lookup.byBasename.get(baseName);
    if (baseMatch) return baseMatch;
  }
  return null;
}

function base64ToUint8Array(base64: string): Uint8Array {
  const clean = base64.replace(/\s+/g, '');
  if (typeof atob === 'function') {
    const bin = atob(clean);
    const out = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
    return out;
  }
  // Node fallback for offline automated tests
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const buf = (globalThis as any).Buffer?.from(clean, 'base64');
  return buf ? new Uint8Array(buf) : new Uint8Array(0);
}

function createObjectUrlFromBytes(bytes: Uint8Array, mime: string, tracker: string[]): string {
  // Sanitize SVG before making a blob URL (strip scripts/event handlers even though <img> isolates SVGs)
  let finalBytes: Uint8Array = bytes;
  if (mime === 'image/svg+xml') {
    const svgText = new TextDecoder('utf-8', { fatal: false })
      .decode(bytes)
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
      .replace(/javascript:/gi, '');
    finalBytes = new TextEncoder().encode(svgText);
  }
  const copied = new Uint8Array(finalBytes.byteLength);
  copied.set(finalBytes);
  const blob = new Blob([copied.buffer], { type: mime });
  if (typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function') {
    const url = URL.createObjectURL(blob);
    tracker.push(url);
    return url;
  }
  return '';
}

// ============================================================================
// Plain Text & Block Helpers
// ============================================================================

function blocksToPlainText(blocks: BookContentBlock[]): string {
  const parts: string[] = [];
  for (const b of blocks) {
    if (b.type === 'heading' || b.type === 'paragraph' || b.type === 'blockquote' || b.type === 'code') {
      if (b.text.trim()) parts.push(b.text.trim());
    } else if (b.type === 'list') {
      parts.push(b.items.map((item, idx) => (b.ordered ? `${idx + 1}. ${item}` : `• ${item}`)).join('\n'));
    } else if (b.type === 'table') {
      parts.push(b.rows.map((row) => row.join(' | ')).join('\n'));
    } else if (b.type === 'image' && b.caption) {
      parts.push(b.caption);
    }
  }
  return parts.join('\n\n').trim();
}

function textToBlocks(text: string): BookContentBlock[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) return [];
  return normalized
    .split(/\n{2,}/)
    .map((p) => p.trim())
    .filter(Boolean)
    .map((p) => ({ type: 'paragraph' as const, text: p }));
}

function countImagesInChapters(chapters: ParsedBookChapter[]): number {
  let total = 0;
  for (const ch of chapters) {
    for (const b of ch.blocks) {
      if (b.type === 'image') total += 1;
    }
  }
  return total;
}

function stripHtmlToReadableText(html: string): string {
  if (typeof DOMParser !== 'undefined') {
    const doc = new DOMParser().parseFromString(html, 'text/html');
    doc.querySelectorAll('script, style, noscript').forEach((el) => el.remove());
    return (doc.body?.textContent || '')
      .replace(/\r\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
  }
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/\s+/g, ' ')
    .trim();
}

// ============================================================================
// XSS-Safe Structured HTML / XHTML Block Extractor (Preserves Exact Image Order)
// ============================================================================

type ImageRefResolver = (
  rawRef: string,
  el?: Element | null
) => { src: string; assetKey?: string } | null;

const BLOCK_TAG_SET = new Set([
  'address', 'article', 'aside', 'blockquote', 'dd', 'details', 'dialog', 'div', 'dl', 'dt',
  'fieldset', 'figcaption', 'figure', 'footer', 'form', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6',
  'header', 'hgroup', 'hr', 'li', 'main', 'nav', 'ol', 'p', 'pre', 'section', 'table', 'ul',
]);

function parseMarkupDocument(rawHtml: string): Document | null {
  if (typeof DOMParser === 'undefined') return null;
  const parser = new DOMParser();
  const looksXhtml = /<\?xml|xmlns\s*=\s*["']http:\/\/www\.w3\.org\/1999\/xhtml["']/i.test(
    rawHtml.slice(0, 600)
  );
  if (looksXhtml) {
    try {
      const xmlDoc = parser.parseFromString(rawHtml, 'application/xhtml+xml');
      if (xmlDoc && !xmlDoc.querySelector('parsererror') && xmlDoc.getElementsByTagName('body').length > 0) {
        return xmlDoc;
      }
    } catch {
      // Fall back to text/html
    }
  }
  return parser.parseFromString(rawHtml, 'text/html');
}

function readImageRefFromElement(el: Element): string {
  const tag = el.localName.toLowerCase();
  if (tag === 'img') {
    return (
      el.getAttribute('src') ||
      el.getAttribute('data-src') ||
      el.getAttribute('data-original') ||
      el.getAttribute('recindex') ||
      el.getAttribute('mediarecindex') ||
      ''
    );
  }
  if (tag === 'image') {
    return (
      el.getAttribute('href') ||
      el.getAttribute('xlink:href') ||
      el.getAttributeNS?.('http://www.w3.org/1999/xlink', 'href') ||
      el.getAttribute('l:href') ||
      el.getAttribute('src') ||
      ''
    );
  }
  if (tag === 'object') {
    const type = (el.getAttribute('type') || '').toLowerCase();
    const data = el.getAttribute('data') || '';
    if (type.startsWith('image/') || isImagePath(data)) return data;
  }
  return '';
}

function extractBlocksFromHtml(
  rawHtml: string,
  resolveImageRef: ImageRefResolver
): { title: string; blocks: BookContentBlock[]; plainText: string } {
  const blocks: BookContentBlock[] = [];

  const doc = parseMarkupDocument(rawHtml);
  if (!doc) {
    // Fallback regex extractor (for environments without DOMParser, e.g., bare Node)
    const titleMatch = rawHtml.match(/<(?:h1|h2|title)[^>]*>([\s\S]*?)<\/(?:h1|h2|title)>/i);
    const title = titleMatch ? stripHtmlToReadableText(titleMatch[1]).slice(0, 80) : '';
    const cleaned = rawHtml
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<script[\s\S]*?<\/script>/gi, '');
    const bodyMatch = cleaned.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[1] : cleaned;
    const tokenRegex = /<(img|image)\b([^>]*?)\/?>|<(h[1-6]|p|blockquote|li|div)\b[^>]*>([\s\S]*?)<\/\3>/gi;
    let m: RegExpExecArray | null;
    while ((m = tokenRegex.exec(bodyHtml)) !== null) {
      if (m[1]) {
        const attrs = m[2] || '';
        const srcM = attrs.match(/(?:src|xlink:href|l:href|href|recindex|mediarecindex)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
        const altM = attrs.match(/alt\s*=\s*(?:"([^"]*)"|'([^']*)')/i);
        const ref = srcM ? (srcM[1] || srcM[2] || srcM[3] || '') : '';
        const resolved = resolveImageRef(ref, null);
        if (resolved) {
          blocks.push({
            type: 'image',
            src: resolved.src,
            assetKey: resolved.assetKey,
            alt: altM ? (altM[1] || altM[2] || '') : undefined,
          });
        }
      } else if (m[3]) {
        const inner = m[4] || '';
        // Emit any nested images inside this block first/inline
        const nestedImgs = Array.from(
          inner.matchAll(/<(?:img|image)\b([^>]*?)\/?>/gi)
        );
        const text = stripHtmlToReadableText(inner);
        if (text) {
          if (/^h[1-6]$/i.test(m[3])) {
            const lvl = Math.min(4, Math.max(1, parseInt(m[3][1], 10) || 2)) as 1 | 2 | 3 | 4;
            blocks.push({ type: 'heading', level: lvl, text });
          } else {
            blocks.push({ type: 'paragraph', text });
          }
        }
        for (const imgM of nestedImgs) {
          const attrs = imgM[1] || '';
          const srcM = attrs.match(/(?:src|xlink:href|l:href|href|recindex|mediarecindex)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i);
          const ref = srcM ? (srcM[1] || srcM[2] || srcM[3] || '') : '';
          const resolved = resolveImageRef(ref, null);
          if (resolved) {
            blocks.push({ type: 'image', src: resolved.src, assetKey: resolved.assetKey });
          }
        }
      }
    }
    const plainText = blocksToPlainText(blocks) || stripHtmlToReadableText(bodyHtml);
    return { title, blocks, plainText };
  }

  // Extract document title from first h1/h2 or <title>
  const h1El = doc.querySelector('h1, h2');
  const titleEl = doc.querySelector('title');
  const extractedTitle = (
    (h1El?.textContent || '').trim() ||
    (titleEl?.textContent || '').trim()
  )
    .replace(/\s+/g, ' ')
    .slice(0, 90);

  const body = doc.body || doc.getElementsByTagName('body')[0] || doc.documentElement;
  if (!body) return { title: extractedTitle, blocks: [], plainText: '' };

  const emitImageFromEl = (el: Element, caption?: string): boolean => {
    const rawRef = readImageRefFromElement(el);
    const resolved = resolveImageRef(rawRef, el);
    if (!resolved) return false;
    const alt = (el.getAttribute('alt') || el.getAttribute('title') || '').trim() || undefined;
    blocks.push({
      type: 'image',
      src: resolved.src,
      assetKey: resolved.assetKey,
      alt,
      caption: caption?.trim() || undefined,
    });
    return true;
  };

  const hasMediaDescendant = (el: Element): boolean => {
    return el.querySelector('img, image, svg, picture, figure, object') !== null;
  };

  const hasBlockChild = (el: Element): boolean => {
    for (let i = 0; i < el.children.length; i++) {
      const childTag = el.children[i].localName.toLowerCase();
      if (BLOCK_TAG_SET.has(childTag) || childTag === 'svg' || childTag === 'picture') {
        return true;
      }
    }
    return false;
  };

  const walkMixedInlineContainer = (container: Element, kind: 'paragraph' | 'blockquote' | 'heading', headingLevel: 1 | 2 | 3 | 4 = 2) => {
    let inlineBuf = '';

    const flushText = () => {
      const cleaned = inlineBuf.replace(/[ \t\f\v]+/g, ' ').replace(/\n{3,}/g, '\n\n').trim();
      inlineBuf = '';
      if (!cleaned) return;
      if (kind === 'heading') {
        blocks.push({ type: 'heading', level: headingLevel, text: cleaned });
      } else if (kind === 'blockquote') {
        blocks.push({ type: 'blockquote', text: cleaned });
      } else {
        blocks.push({ type: 'paragraph', text: cleaned });
      }
    };

    const visitInline = (node: Node) => {
      if (node.nodeType === 3) {
        inlineBuf += node.textContent || '';
        return;
      }
      if (node.nodeType !== 1) return;
      const el = node as Element;
      const tag = el.localName.toLowerCase();
      if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'iframe') return;
      if (tag === 'br') {
        inlineBuf += '\n';
        return;
      }
      if (tag === 'img' || tag === 'image' || tag === 'object') {
        flushText();
        emitImageFromEl(el);
        return;
      }
      if (tag === 'svg') {
        const svgImgs = el.getElementsByTagName('image');
        const svgImgsNs = el.getElementsByTagNameNS?.('*', 'image');
        const imgList = svgImgs.length > 0 ? svgImgs : svgImgsNs;
        if (imgList && imgList.length > 0) {
          flushText();
          for (let i = 0; i < imgList.length; i++) {
            emitImageFromEl(imgList[i]);
          }
        }
        return;
      }
      if (tag === 'picture') {
        const img = el.querySelector('img');
        if (img) {
          flushText();
          emitImageFromEl(img);
        }
        return;
      }
      for (let i = 0; i < el.childNodes.length; i++) {
        visitInline(el.childNodes[i]);
      }
    };

    for (let i = 0; i < container.childNodes.length; i++) {
      visitInline(container.childNodes[i]);
    }
    flushText();
  };

  const walkNode = (node: Node) => {
    if (node.nodeType === 3) {
      const text = (node.textContent || '').replace(/\s+/g, ' ').trim();
      if (text) blocks.push({ type: 'paragraph', text });
      return;
    }
    if (node.nodeType !== 1) return;
    const el = node as Element;
    const tag = el.localName.toLowerCase();

    if (tag === 'script' || tag === 'style' || tag === 'noscript' || tag === 'head' || tag === 'iframe') {
      return;
    }

    if (tag === 'hr') {
      blocks.push({ type: 'hr' });
      return;
    }

    if (tag === 'img' || tag === 'image' || tag === 'object') {
      emitImageFromEl(el);
      return;
    }

    if (tag === 'picture') {
      const img = el.querySelector('img');
      if (img) {
        emitImageFromEl(img);
        return;
      }
      const source = el.querySelector('source[srcset]');
      if (source) {
        const firstSrc = (source.getAttribute('srcset') || '').split(',')[0]?.trim().split(/\s+/)[0] || '';
        const resolved = resolveImageRef(firstSrc, source);
        if (resolved) {
          blocks.push({ type: 'image', src: resolved.src, assetKey: resolved.assetKey });
        }
      }
      return;
    }

    if (tag === 'svg') {
      const svgImgs = el.getElementsByTagName('image');
      const svgImgsNs = el.getElementsByTagNameNS?.('*', 'image');
      const imgList = svgImgs.length > 0 ? svgImgs : svgImgsNs;
      if (imgList && imgList.length > 0) {
        for (let i = 0; i < imgList.length; i++) {
          emitImageFromEl(imgList[i]);
        }
      }
      return;
    }

    if (tag === 'figure') {
      const capEl = el.querySelector('figcaption');
      const caption = (capEl?.textContent || '').replace(/\s+/g, ' ').trim();
      const imgs = el.querySelectorAll('img');
      const svgImgs = el.getElementsByTagNameNS ? el.getElementsByTagNameNS('*', 'image') : [];
      let emittedAny = false;
      imgs.forEach((img, idx) => {
        if (emitImageFromEl(img, idx === imgs.length - 1 ? caption : undefined)) emittedAny = true;
      });
      for (let i = 0; i < svgImgs.length; i++) {
        if (emitImageFromEl(svgImgs[i], i === svgImgs.length - 1 ? caption : undefined)) emittedAny = true;
      }
      if (!emittedAny) {
        for (let i = 0; i < el.childNodes.length; i++) walkNode(el.childNodes[i]);
      }
      return;
    }

    if (/^h[1-6]$/.test(tag)) {
      const lvl = Math.min(4, Math.max(1, parseInt(tag[1], 10) || 2)) as 1 | 2 | 3 | 4;
      if (hasMediaDescendant(el)) {
        walkMixedInlineContainer(el, 'heading', lvl);
      } else {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'heading', level: lvl, text });
      }
      return;
    }

    if (tag === 'pre') {
      const text = (el.textContent || '').replace(/\r\n/g, '\n').trim();
      if (text) blocks.push({ type: 'code', text });
      return;
    }

    if (tag === 'blockquote') {
      if (hasBlockChild(el)) {
        for (let i = 0; i < el.childNodes.length; i++) walkNode(el.childNodes[i]);
      } else if (hasMediaDescendant(el)) {
        walkMixedInlineContainer(el, 'blockquote');
      } else {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'blockquote', text });
      }
      return;
    }

    if (tag === 'ul' || tag === 'ol') {
      const items: string[] = [];
      const childLis = Array.from(el.children).filter((c) => c.localName.toLowerCase() === 'li');
      for (const li of childLis) {
        const imgs = li.querySelectorAll('img');
        imgs.forEach((img) => emitImageFromEl(img));
        const text = (li.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) items.push(text);
      }
      if (items.length > 0) {
        blocks.push({ type: 'list', ordered: tag === 'ol', items });
      }
      return;
    }

    if (tag === 'table') {
      const rows: string[][] = [];
      const trs = el.querySelectorAll('tr');
      trs.forEach((tr) => {
        const cells: string[] = [];
        tr.querySelectorAll('th, td').forEach((cell) => {
          cell.querySelectorAll('img').forEach((img) => emitImageFromEl(img));
          cells.push((cell.textContent || '').replace(/\s+/g, ' ').trim());
        });
        if (cells.some(Boolean)) rows.push(cells);
      });
      if (rows.length > 0) {
        blocks.push({ type: 'table', rows });
      }
      return;
    }

    if (tag === 'p') {
      if (hasMediaDescendant(el)) {
        walkMixedInlineContainer(el, 'paragraph');
      } else {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'paragraph', text });
      }
      return;
    }

    // Container tags (div, section, article, span, body, etc.)
    if (hasBlockChild(el)) {
      let looseInline = '';
      const flushLoose = () => {
        const t = looseInline.replace(/\s+/g, ' ').trim();
        looseInline = '';
        if (t) blocks.push({ type: 'paragraph', text: t });
      };
      for (let i = 0; i < el.childNodes.length; i++) {
        const child = el.childNodes[i];
        if (child.nodeType === 3) {
          looseInline += child.textContent || '';
        } else if (child.nodeType === 1) {
          const cEl = child as Element;
          const cTag = cEl.localName.toLowerCase();
          if (BLOCK_TAG_SET.has(cTag) || cTag === 'img' || cTag === 'image' || cTag === 'svg' || cTag === 'picture' || hasMediaDescendant(cEl)) {
            flushLoose();
            walkNode(cEl);
          } else {
            looseInline += cEl.textContent || '';
          }
        }
      }
      flushLoose();
      return;
    }

    if (hasMediaDescendant(el)) {
      walkMixedInlineContainer(el, 'paragraph');
      return;
    }

    const leafText = (el.textContent || '').replace(/\s+/g, ' ').trim();
    if (leafText) {
      blocks.push({ type: 'paragraph', text: leafText });
    }
  };

  walkNode(body);

  const plainText = blocksToPlainText(blocks);
  return { title: extractedTitle, blocks, plainText };
}

// ============================================================================
// 1. EPUB & iBooks Parser (OPF Spine + Relative/SVG Images + Lazy Blob Resolver)
// ============================================================================

async function parseEpubOrIbooks(
  zip: JSZip,
  entries: string[],
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument | null> {
  const lookup = buildZipLookup(entries);
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const entry = zip.files[assetKey];
    if (!entry || entry.dir) return null;
    try {
      const bytes = await entry.async('uint8array');
      const mime = detectImageMimeFromBytes(bytes, assetKey) || 'image/jpeg';
      const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
      if (url) assetUrlCache.set(assetKey, url);
      return url || null;
    } catch {
      return null;
    }
  };

  // Step 1: Locate OPF package path from META-INF/container.xml
  let opfPath = '';
  const containerEntry = findZipEntry(lookup, '', 'META-INF/container.xml');
  if (containerEntry && zip.files[containerEntry]) {
    const containerXml = await zip.files[containerEntry].async('string');
    const rootfileMatch = containerXml.match(/full-path\s*=\s*["']([^"']+)["']/i);
    if (rootfileMatch) {
      opfPath = findZipEntry(lookup, '', rootfileMatch[1]) || rootfileMatch[1];
    }
  }
  if (!opfPath) {
    opfPath = entries.find((e) => /\.opf$/i.test(e)) || '';
  }

  let bookTitle = cleanBaseTitle;
  let bookAuthor = 'eBook';
  let coverAssetKey: string | null = null;
  const manifestMap = new Map<string, { href: string; zipPath: string | null; mediaType: string; properties: string }>();
  const spineZipPaths: string[] = [];
  const tocTitleMap = new Map<string, string>();

  // Step 2: Parse OPF metadata, manifest, and spine reading order
  if (opfPath && zip.files[opfPath]) {
    const opfXml = await zip.files[opfPath].async('string');

    const dcTitleMatch = opfXml.match(/<dc:title[^>]*>([\s\S]*?)<\/dc:title>/i);
    if (dcTitleMatch) {
      const cleaned = stripHtmlToReadableText(dcTitleMatch[1]);
      if (cleaned) bookTitle = cleaned;
    }
    const dcCreatorMatch = opfXml.match(/<dc:creator[^>]*>([\s\S]*?)<\/dc:creator>/i);
    if (dcCreatorMatch) {
      const cleaned = stripHtmlToReadableText(dcCreatorMatch[1]);
      if (cleaned) bookAuthor = cleaned;
    }

    // Cover meta (EPUB 2)
    let coverMetaId = '';
    const coverMetaMatch1 = opfXml.match(/<meta[^>]*name\s*=\s*["']cover["'][^>]*content\s*=\s*["']([^"']+)["'][^>]*\/?>/i);
    const coverMetaMatch2 = opfXml.match(/<meta[^>]*content\s*=\s*["']([^"']+)["'][^>]*name\s*=\s*["']cover["'][^>]*\/?>/i);
    coverMetaId = (coverMetaMatch1?.[1] || coverMetaMatch2?.[1] || '').trim();

    // Manifest items
    const itemRegex = /<item\b([^>]+)\/?>/gi;
    let im: RegExpExecArray | null;
    while ((im = itemRegex.exec(opfXml)) !== null) {
      const attrs = im[1];
      const id = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      const href = attrs.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      const mediaType = attrs.match(/\bmedia-type\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      const properties = attrs.match(/\bproperties\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      if (!id || !href) continue;
      const zipPath = findZipEntry(lookup, opfPath, href, opfPath);
      manifestMap.set(id, { href, zipPath, mediaType, properties });

      if (
        (!coverAssetKey && /\bcover-image\b/i.test(properties) && zipPath) ||
        (!coverAssetKey && coverMetaId && id === coverMetaId && zipPath && (mediaType.startsWith('image/') || isImagePath(zipPath)))
      ) {
        coverAssetKey = zipPath;
      }
    }

    // Spine order
    const spineMatch = opfXml.match(/<spine[^>]*>([\s\S]*?)<\/spine>/i);
    if (spineMatch) {
      const itemrefRegex = /<itemref\b([^>]+)\/?>/gi;
      let rm: RegExpExecArray | null;
      while ((rm = itemrefRegex.exec(spineMatch[1])) !== null) {
        const idref = rm[1].match(/\bidref\s*=\s*["']([^"']+)["']/i)?.[1];
        if (!idref) continue;
        const item = manifestMap.get(idref);
        if (item?.zipPath && zip.files[item.zipPath]) {
          spineZipPaths.push(item.zipPath);
        }
      }
    }

    // Optional TOC labels from NCX
    const ncxEntry = Array.from(manifestMap.values()).find((m) => /ncx/i.test(m.mediaType) || /\.ncx$/i.test(m.href))?.zipPath
      || entries.find((e) => /\.ncx$/i.test(e));
    if (ncxEntry && zip.files[ncxEntry]) {
      try {
        const ncxXml = await zip.files[ncxEntry].async('string');
        const navPointRegex = /<navLabel[^>]*>[\s\S]*?<text[^>]*>([\s\S]*?)<\/text>[\s\S]*?<\/navLabel>[\s\S]*?<content[^>]*src\s*=\s*["']([^"']+)["']/gi;
        let nm: RegExpExecArray | null;
        while ((nm = navPointRegex.exec(ncxXml)) !== null) {
          const label = stripHtmlToReadableText(nm[1]).slice(0, 90);
          const target = findZipEntry(lookup, ncxEntry, nm[2], opfPath);
          if (label && target && !tocTitleMap.has(target)) {
            tocTitleMap.set(target, label);
          }
        }
      } catch {
        // Ignore malformed NCX
      }
    }
  }

  // Fallback chapter list if OPF spine was empty
  const orderedFiles =
    spineZipPaths.length > 0
      ? spineZipPaths
      : entries
          .filter(
            (name) =>
              /\.(x?html?)$/i.test(name) &&
              !/container\.xml|toc\.ncx|content\.opf|__MACOSX/i.test(name)
          )
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  const chapters: ParsedBookChapter[] = [];
  const referencedImageKeys = new Set<string>();
  let combinedText = '';

  for (let i = 0; i < orderedFiles.length; i++) {
    const chapterPath = orderedFiles[i];
    const fileObj = zip.files[chapterPath];
    if (!fileObj || fileObj.dir) continue;

    // Handle rare spine entries that point directly to an image file
    if (isImagePath(chapterPath)) {
      referencedImageKeys.add(chapterPath);
      const label = tocTitleMap.get(chapterPath) || `Page ${chapters.length + 1}`;
      chapters.push({
        id: `epub-ch-${chapters.length + 1}`,
        title: label,
        content: `[Image: ${label}]`,
        blocks: [{ type: 'image', src: '', assetKey: chapterPath, alt: label }],
        pageNumber: chapters.length + 1,
      });
      continue;
    }

    const rawMarkup = await fileObj.async('string');
    const { title: htmlTitle, blocks, plainText } = extractBlocksFromHtml(rawMarkup, (rawRef) => {
      if (!rawRef) return null;
      if (isSafeImageSrc(rawRef)) {
        return { src: rawRef.trim() };
      }
      const matchedZipKey = findZipEntry(lookup, chapterPath, rawRef, opfPath);
      if (matchedZipKey && zip.files[matchedZipKey]) {
        referencedImageKeys.add(matchedZipKey);
        return { src: '', assetKey: matchedZipKey };
      }
      return null;
    });

    const hasImages = blocks.some((b) => b.type === 'image');
    if (plainText.length === 0 && !hasImages) continue;

    const chapterTitle =
      tocTitleMap.get(chapterPath) ||
      htmlTitle ||
      `Section ${chapters.length + 1}`;

    chapters.push({
      id: `epub-ch-${chapters.length + 1}`,
      title: chapterTitle,
      content: plainText || `[Illustrated Page: ${chapterTitle}]`,
      blocks,
      pageNumber: chapters.length + 1,
    });

    if (plainText) {
      combinedText += (combinedText ? '\n\n' : '') + plainText;
    }
  }

  // If OPF declared a cover image that wasn't already inside a spine page, prepend a Cover page
  if (coverAssetKey && !referencedImageKeys.has(coverAssetKey) && zip.files[coverAssetKey]) {
    referencedImageKeys.add(coverAssetKey);
    chapters.unshift({
      id: 'epub-cover',
      title: 'Cover',
      content: `${bookTitle} — Cover`,
      blocks: [
        { type: 'image', src: '', assetKey: coverAssetKey, alt: `${bookTitle} Cover` },
      ],
      pageNumber: 0,
    });
    chapters.forEach((ch, idx) => {
      ch.pageNumber = idx + 1;
    });
  }

  // Edge case: EPUB contains images only and zero parseable HTML
  if (chapters.length === 0) {
    const imgEntries = entries
      .filter((e) => isImagePath(e) && !/__MACOSX/i.test(e))
      .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
    for (let i = 0; i < imgEntries.length; i++) {
      chapters.push({
        id: `epub-img-${i + 1}`,
        title: `Page ${i + 1}`,
        content: `[Page ${i + 1}]`,
        blocks: [{ type: 'image', src: '', assetKey: imgEntries[i], alt: `Page ${i + 1}` }],
        pageNumber: i + 1,
      });
    }
  }

  if (chapters.length === 0) return null;

  // Eagerly resolve cover + first chapter images so the initial view shows pictures immediately
  let coverUrl: string | undefined;
  if (coverAssetKey) {
    coverUrl = (await resolveAssetUrl(coverAssetKey)) || undefined;
  }
  const firstChapter = chapters[0];
  for (const b of firstChapter.blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      const resolved = await resolveAssetUrl(b.assetKey);
      if (resolved) {
        b.src = resolved;
        if (!coverUrl) coverUrl = resolved;
      }
    }
  }

  const totalImages = countImagesInChapters(chapters);

  return {
    title: bookTitle,
    author: bookAuthor,
    format: formatLabel,
    extension: ext,
    coverUrl,
    totalImages,
    chapters,
    fullText: combinedText || chapters.map((c) => c.content).join('\n\n'),
    metadata: {
      chapterCount: String(chapters.length),
      imageCount: String(totalImages),
    },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

// ============================================================================
// 2. FictionBook 2.0 (.fb2 / .fbz) & 3.0 (.fb3) Parser with <binary> Images
// ============================================================================

function decodeXmlBuffer(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const asciiHead = new TextDecoder('ascii', { fatal: false }).decode(bytes.subarray(0, Math.min(256, bytes.length)));
  const encMatch = asciiHead.match(/encoding\s*=\s*["']([^"']+)["']/i);
  const encoding = (encMatch?.[1] || 'utf-8').toLowerCase();
  try {
    return new TextDecoder(encoding, { fatal: false }).decode(bytes);
  } catch {
    return new TextDecoder('utf-8', { fatal: false }).decode(bytes);
  }
}

async function parseFb2Buffer(
  buffer: ArrayBuffer,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument> {
  const xmlText = decodeXmlBuffer(buffer);
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();
  const binaryStore = new Map<string, { mime: string; base64: string }>();

  // Extract all <binary id="..." content-type="...">base64</binary> tags first (fast regex avoids giant DOM text nodes)
  const binaryRegex = /<binary\b([^>]*)>([\s\S]*?)<\/binary>/gi;
  let bm: RegExpExecArray | null;
  while ((bm = binaryRegex.exec(xmlText)) !== null) {
    const attrs = bm[1];
    const id = attrs.match(/\bid\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || '';
    const mime = attrs.match(/\bcontent-type\s*=\s*["']([^"']+)["']/i)?.[1]?.trim() || 'image/jpeg';
    const base64 = bm[2].trim();
    if (id && base64) {
      binaryStore.set(id, { mime, base64 });
      binaryStore.set(id.toLowerCase(), { mime, base64 });
    }
  }

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const cleanId = assetKey.replace(/^fb2:/, '').replace(/^#/, '');
    const bin = binaryStore.get(cleanId) || binaryStore.get(cleanId.toLowerCase());
    if (!bin) return null;
    try {
      const bytes = base64ToUint8Array(bin.base64);
      const mime = detectImageMimeFromBytes(bytes, cleanId) || bin.mime || 'image/jpeg';
      const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
      if (url) assetUrlCache.set(assetKey, url);
      return url || null;
    } catch {
      return null;
    }
  };

  // Strip <binary> payloads before parsing body XML so DOMParser stays blazingly fast
  const xmlWithoutBinaries = xmlText.replace(/<binary\b[^>]*>[\s\S]*?<\/binary>/gi, '');

  let bookTitle = cleanBaseTitle;
  let bookAuthor = 'FictionBook';
  const titleMatch = xmlWithoutBinaries.match(/<book-title[^>]*>([\s\S]*?)<\/book-title>/i);
  if (titleMatch) bookTitle = stripHtmlToReadableText(titleMatch[1]) || cleanBaseTitle;

  const authorBlock = xmlWithoutBinaries.match(/<title-info[^>]*>[\s\S]*?<author[^>]*>([\s\S]*?)<\/author>/i);
  if (authorBlock) {
    const first = stripHtmlToReadableText(authorBlock[1].match(/<first-name[^>]*>([\s\S]*?)<\/first-name>/i)?.[1] || '');
    const last = stripHtmlToReadableText(authorBlock[1].match(/<last-name[^>]*>([\s\S]*?)<\/last-name>/i)?.[1] || '');
    const combined = [first, last].filter(Boolean).join(' ').trim();
    if (combined) bookAuthor = combined;
  }

  const resolveFb2ImageRef = (rawRef: string): { src: string; assetKey?: string } | null => {
    const cleanId = rawRef.replace(/^#/, '').trim();
    if (!cleanId) return null;
    if (binaryStore.has(cleanId) || binaryStore.has(cleanId.toLowerCase())) {
      return { src: '', assetKey: `fb2:${cleanId}` };
    }
    return null;
  };

  const chapters: ParsedBookChapter[] = [];

  // Cover & Annotation
  const coverMatch = xmlWithoutBinaries.match(/<coverpage[^>]*>([\s\S]*?)<\/coverpage>/i);
  const annotationMatch = xmlWithoutBinaries.match(/<annotation[^>]*>([\s\S]*?)<\/annotation>/i);
  const coverBlocks: BookContentBlock[] = [];
  let coverAssetKey: string | undefined;

  if (coverMatch) {
    const hrefMatch = coverMatch[1].match(/(?:l:href|xlink:href|href)\s*=\s*["']([^"']+)["']/i);
    if (hrefMatch) {
      const resolved = resolveFb2ImageRef(hrefMatch[1]);
      if (resolved?.assetKey) {
        coverAssetKey = resolved.assetKey;
        coverBlocks.push({ type: 'image', src: '', assetKey: resolved.assetKey, alt: `${bookTitle} Cover` });
      }
    }
  }
  if (annotationMatch) {
    const annText = stripHtmlToReadableText(annotationMatch[1]);
    if (annText) {
      coverBlocks.push({ type: 'heading', level: 2, text: bookTitle });
      coverBlocks.push(...textToBlocks(annText));
    }
  }
  if (coverBlocks.length > 0) {
    chapters.push({
      id: 'fb2-cover',
      title: 'Cover & Overview',
      content: blocksToPlainText(coverBlocks) || `${bookTitle} — Cover`,
      blocks: coverBlocks,
      pageNumber: 1,
    });
  }

  // Parse <body> sections via DOMParser (with regex fallback)
  const doc = typeof DOMParser !== 'undefined'
    ? new DOMParser().parseFromString(xmlWithoutBinaries, 'application/xml')
    : null;

  const parseFb2SectionEl = (sectionEl: Element, fallbackIdx: number) => {
    const blocks: BookContentBlock[] = [];
    let sectionTitle = '';

    const walkFb2Node = (el: Element) => {
      const tag = el.localName.toLowerCase();
      if (tag === 'title') {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) {
          if (!sectionTitle) sectionTitle = text.slice(0, 90);
          blocks.push({ type: 'heading', level: 2, text });
        }
        return;
      }
      if (tag === 'subtitle') {
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'heading', level: 3, text });
        return;
      }
      if (tag === 'image') {
        const ref = readImageRefFromElement(el);
        const resolved = resolveFb2ImageRef(ref);
        if (resolved) {
          blocks.push({
            type: 'image',
            src: resolved.src,
            assetKey: resolved.assetKey,
            alt: el.getAttribute('alt') || el.getAttribute('title') || undefined,
          });
        }
        return;
      }
      if (tag === 'p' || tag === 'v') {
        const imgs = Array.from(el.getElementsByTagNameNS('*', 'image'));
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'paragraph', text });
        for (const imgEl of imgs) walkFb2Node(imgEl);
        return;
      }
      if (tag === 'cite' || tag === 'epigraph' || tag === 'poem' || tag === 'stanza') {
        const imgs = Array.from(el.getElementsByTagNameNS('*', 'image'));
        const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
        if (text) blocks.push({ type: 'blockquote', text });
        for (const imgEl of imgs) walkFb2Node(imgEl);
        return;
      }
      if (tag === 'empty-line') {
        return;
      }
      if (tag === 'table') {
        const rows: string[][] = [];
        Array.from(el.getElementsByTagName('tr')).forEach((tr) => {
          const cells = Array.from(tr.children).map((c) => (c.textContent || '').replace(/\s+/g, ' ').trim());
          if (cells.some(Boolean)) rows.push(cells);
        });
        if (rows.length > 0) blocks.push({ type: 'table', rows });
        return;
      }
      for (let i = 0; i < el.children.length; i++) {
        const child = el.children[i];
        if (child.localName.toLowerCase() === 'section') continue; // Handled as child chapter
        walkFb2Node(child);
      }
    };

    walkFb2Node(sectionEl);

    const plainText = blocksToPlainText(blocks);
    if (plainText || blocks.some((b) => b.type === 'image')) {
      chapters.push({
        id: `fb2-sec-${chapters.length + 1}`,
        title: sectionTitle || `Section ${fallbackIdx}`,
        content: plainText || `[Illustrated Section ${fallbackIdx}]`,
        blocks,
        pageNumber: chapters.length + 1,
      });
    }

    // Recurse nested <section>s as sequential chapters
    const childSections = Array.from(sectionEl.children).filter(
      (c) => c.localName.toLowerCase() === 'section'
    );
    childSections.forEach((childSec, i) => parseFb2SectionEl(childSec, chapters.length + 1 + i));
  };

  if (doc && !doc.querySelector('parsererror')) {
    const bodies = Array.from(doc.getElementsByTagName('body'));
    for (const body of bodies) {
      const topSections = Array.from(body.children).filter(
        (c) => c.localName.toLowerCase() === 'section'
      );
      if (topSections.length > 0) {
        topSections.forEach((sec, idx) => parseFb2SectionEl(sec, idx + 1));
      } else {
        parseFb2SectionEl(body, chapters.length + 1);
      }
    }
  } else {
    // Regex fallback if XML had minor syntax issues or no DOMParser
    const bodyMatch = xmlWithoutBinaries.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
    const bodyHtml = bodyMatch ? bodyMatch[1] : xmlWithoutBinaries;
    const { blocks, plainText } = extractBlocksFromHtml(bodyHtml, (ref) => resolveFb2ImageRef(ref));
    if (blocks.length > 0) {
      chapters.push({
        id: 'fb2-body-1',
        title: bookTitle,
        content: plainText || bookTitle,
        blocks,
        pageNumber: chapters.length + 1,
      });
    }
  }

  if (chapters.length === 0) {
    chapters.push({
      id: 'fb2-empty',
      title: bookTitle,
      content: '(No readable content extracted from FB2.)',
      blocks: [{ type: 'paragraph', text: '(No readable content extracted from FB2.)' }],
      pageNumber: 1,
    });
  }

  // Eagerly resolve cover & first chapter images
  let coverUrl: string | undefined;
  if (coverAssetKey) {
    coverUrl = (await resolveAssetUrl(coverAssetKey)) || undefined;
  }
  for (const b of chapters[0].blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      const u = await resolveAssetUrl(b.assetKey);
      if (u) {
        b.src = u;
        if (!coverUrl) coverUrl = u;
      }
    }
  }

  const totalImages = countImagesInChapters(chapters);

  return {
    title: bookTitle,
    author: bookAuthor,
    format: formatLabel,
    extension: ext,
    coverUrl,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: {
      chapterCount: String(chapters.length),
      imageCount: String(totalImages),
    },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

// ============================================================================
// 3. Kindle / Mobipocket / PalmDB Parser (.mobi, .prc, .azw, .azw3, .azw4, .pdb)
// ============================================================================

function decompressPalmDocLz77(input: Uint8Array): Uint8Array {
  const out: number[] = [];
  let i = 0;
  while (i < input.length) {
    const c = input[i++];
    if (c >= 0x01 && c <= 0x08) {
      // Literal copy of next c bytes
      for (let j = 0; j < c && i < input.length; j++) {
        out.push(input[i++]);
      }
    } else if (c <= 0x7f) {
      // Literal byte
      out.push(c);
    } else if (c >= 0xc0) {
      // Space + (c ^ 0x80)
      out.push(0x20);
      out.push(c ^ 0x80);
    } else {
      // 0x80..0xBF: length-distance pair
      if (i >= input.length) break;
      const next = input[i++];
      const pair = (c << 8) | next;
      const distance = (pair >> 3) & 0x07ff;
      const length = (pair & 0x07) + 3;
      if (distance === 0 || distance > out.length) continue;
      for (let j = 0; j < length; j++) {
        out.push(out[out.length - distance]);
      }
    }
  }
  return new Uint8Array(out);
}

function trimMobiTrailingEntries(record: Uint8Array, extraDataFlags: number): Uint8Array {
  let end = record.length;
  // Strip trailing variable-length entries indicated by bits 1..15
  for (let bit = 15; bit >= 1; bit--) {
    if ((extraDataFlags & (1 << bit)) === 0) continue;
    if (end <= 0) break;
    // Read backward varint (MSB set on final byte)
    let size = 0;
    let shift = 0;
    let pos = end - 1;
    while (pos >= 0) {
      const b = record[pos];
      size |= (b & 0x7f) << shift;
      shift += 7;
      if ((b & 0x80) !== 0 || shift >= 28) break;
      pos--;
    }
    if (size > 0 && size <= end) {
      end -= size;
    }
  }
  // Bit 0: multibyte character overlap count in last byte (lower 2 bits + 1)
  if ((extraDataFlags & 1) !== 0 && end > 0) {
    const overlapSize = (record[end - 1] & 0x03) + 1;
    if (overlapSize <= end) {
      end -= overlapSize;
    }
  }
  return record.subarray(0, Math.max(0, end));
}

function carveEmbeddedImagesFromBinary(bytes: Uint8Array, maxImages = 80): Array<{ bytes: Uint8Array; mime: string }> {
  const found: Array<{ bytes: Uint8Array; mime: string }> = [];
  let i = 0;
  const len = bytes.length;

  while (i < len - 16 && found.length < maxImages) {
    // PNG: 89 50 4E 47 0D 0A 1A 0A ... IEND (49 45 4E 44 AE 42 60 82)
    if (
      bytes[i] === 0x89 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x4e && bytes[i + 3] === 0x47 &&
      bytes[i + 4] === 0x0d && bytes[i + 5] === 0x0a && bytes[i + 6] === 0x1a && bytes[i + 7] === 0x0a
    ) {
      let end = -1;
      for (let j = i + 8; j < Math.min(len - 8, i + 8_000_000); j++) {
        if (
          bytes[j] === 0x49 && bytes[j + 1] === 0x45 && bytes[j + 2] === 0x4e && bytes[j + 3] === 0x44 &&
          bytes[j + 4] === 0xae && bytes[j + 5] === 0x42 && bytes[j + 6] === 0x60 && bytes[j + 7] === 0x82
        ) {
          end = j + 8;
          break;
        }
      }
      if (end > i + 64) {
        found.push({ bytes: bytes.slice(i, end), mime: 'image/png' });
        i = end;
        continue;
      }
    }

    // JPEG: FF D8 FF (E0/E1/E2/DB/EE/FE) ... FF D9
    if (
      bytes[i] === 0xff && bytes[i + 1] === 0xd8 && bytes[i + 2] === 0xff &&
      (bytes[i + 3] === 0xe0 || bytes[i + 3] === 0xe1 || bytes[i + 3] === 0xe2 || bytes[i + 3] === 0xdb || bytes[i + 3] === 0xee)
    ) {
      let end = -1;
      for (let j = i + 4; j < Math.min(len - 1, i + 8_000_000); j++) {
        if (bytes[j] === 0xff && bytes[j + 1] === 0xd9) {
          end = j + 2;
          // Ensure it's a real image (> 1.5 KB) rather than a tiny thumbnail marker inside EXIF
          if (end - i > 1500) break;
        }
      }
      if (end > i + 1500) {
        found.push({ bytes: bytes.slice(i, end), mime: 'image/jpeg' });
        i = end;
        continue;
      }
    }

    i += 1;
  }
  return found;
}

function findEmbeddedPdfBytes(bytes: Uint8Array): Uint8Array | null {
  // Scan for %PDF-1.
  const limit = Math.min(bytes.length - 8, 2 * 1024 * 1024);
  for (let i = 0; i < limit; i++) {
    if (
      bytes[i] === 0x25 && bytes[i + 1] === 0x50 && bytes[i + 2] === 0x44 &&
      bytes[i + 3] === 0x46 && bytes[i + 4] === 0x2d
    ) {
      // Find last %%EOF
      for (let j = bytes.length - 5; j > i + 100; j--) {
        if (
          bytes[j] === 0x25 && bytes[j + 1] === 0x25 && bytes[j + 2] === 0x45 &&
          bytes[j + 3] === 0x4f && bytes[j + 4] === 0x46
        ) {
          return bytes.slice(i, Math.min(bytes.length, j + 7));
        }
      }
      return bytes.slice(i);
    }
  }
  return null;
}

async function parseMobiOrKindle(
  buffer: ArrayBuffer,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument | null> {
  const bytes = new Uint8Array(buffer);
  const view = new DataView(buffer);

  // AZW4 Print Replica wraps a full PDF inside the PDB container!
  if (ext === '.azw4') {
    const pdfBytes = findEmbeddedPdfBytes(bytes);
    if (pdfBytes) {
      const pdfCopy = new Uint8Array(pdfBytes.byteLength);
      pdfCopy.set(pdfBytes);
      const pdfBlob = new Blob([pdfCopy.buffer], { type: 'application/pdf' });
      return parsePdfBook(pdfBlob, cleanBaseTitle, ext, formatLabel);
    }
  }

  if (bytes.length < 86) return null;

  const numRecords = view.getUint16(76, false);
  if (numRecords < 2 || 78 + numRecords * 8 > bytes.length) return null;

  const recordOffsets: number[] = [];
  for (let r = 0; r < numRecords; r++) {
    const off = view.getUint32(78 + r * 8, false);
    recordOffsets.push(off);
  }

  const getRecord = (idx: number): Uint8Array => {
    if (idx < 0 || idx >= numRecords) return new Uint8Array(0);
    const start = recordOffsets[idx];
    const end = idx + 1 < numRecords ? recordOffsets[idx + 1] : bytes.length;
    if (start >= bytes.length || end <= start) return new Uint8Array(0);
    return bytes.subarray(start, Math.min(bytes.length, end));
  };

  const rec0 = getRecord(0);
  if (rec0.length < 16) return null;
  const rec0View = new DataView(rec0.buffer, rec0.byteOffset, rec0.byteLength);

  const compression = rec0View.getUint16(0, false); // 1 = none, 2 = PalmDOC LZ77, 17480 = HUFF/CDIC
  const textRecordCount = rec0View.getUint16(8, false);
  const encryption = rec0View.getUint16(12, false);
  if (encryption !== 0) {
    return {
      title: cleanBaseTitle,
      author: 'Kindle / MOBI',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: [
        {
          id: 'drm-notice',
          title: 'DRM-Protected Book',
          content:
            'This Kindle/MOBI file is encrypted with DRM and cannot be read without a DRM-free copy.',
          blocks: [
            {
              type: 'paragraph',
              text: 'This Kindle/MOBI file is encrypted with DRM and cannot be read without a DRM-free copy.',
            },
          ],
          pageNumber: 1,
        },
      ],
      fullText: 'DRM-Protected Book',
      metadata: { drm: 'true' },
    };
  }

  const hasMobiMagic =
    rec0.length >= 20 &&
    rec0[16] === 0x4d && rec0[17] === 0x4f && rec0[18] === 0x42 && rec0[19] === 0x49;

  let mobiHeaderLen = 0;
  let textEncoding = 65001; // UTF-8
  let firstImageIndex = textRecordCount + 1;
  let extraDataFlags = 0;
  let bookTitle = cleanBaseTitle;
  let bookAuthor = 'Kindle / MOBI';
  let coverOffset = -1;

  if (hasMobiMagic && rec0.length >= 132) {
    mobiHeaderLen = rec0View.getUint32(20, false);
    textEncoding = rec0View.getUint32(28, false);
    const fullNameOffset = rec0View.getUint32(84, false);
    const fullNameLen = rec0View.getUint32(88, false);
    const rawFirstImg = rec0View.getUint32(108, false);
    if (rawFirstImg > 0 && rawFirstImg < numRecords) {
      firstImageIndex = rawFirstImg;
    }
    if (mobiHeaderLen >= 228 && rec0.length >= 244) {
      extraDataFlags = rec0View.getUint16(242, false);
    }

    const decoderName = textEncoding === 1252 ? 'windows-1252' : 'utf-8';
    const metaDecoder = new TextDecoder(decoderName, { fatal: false });

    if (fullNameOffset > 0 && fullNameLen > 0 && fullNameOffset + fullNameLen <= rec0.length) {
      const parsedTitle = metaDecoder.decode(rec0.subarray(fullNameOffset, fullNameOffset + fullNameLen)).trim();
      if (parsedTitle) bookTitle = parsedTitle;
    }

    // Parse EXTH header if flag bit 0x40 is set
    const exthFlags = rec0View.getUint32(128, false);
    const exthStart = 16 + mobiHeaderLen;
    if ((exthFlags & 0x40) !== 0 && exthStart + 12 <= rec0.length) {
      if (
        rec0[exthStart] === 0x45 && rec0[exthStart + 1] === 0x58 &&
        rec0[exthStart + 2] === 0x54 && rec0[exthStart + 3] === 0x48
      ) {
        const exthCount = rec0View.getUint32(exthStart + 8, false);
        let pos = exthStart + 12;
        for (let e = 0; e < exthCount && pos + 8 <= rec0.length; e++) {
          const recType = rec0View.getUint32(pos, false);
          const recLen = rec0View.getUint32(pos + 4, false);
          if (recLen < 8 || pos + recLen > rec0.length) break;
          const payload = rec0.subarray(pos + 8, pos + recLen);
          if (recType === 100) {
            const auth = metaDecoder.decode(payload).trim();
            if (auth) bookAuthor = auth;
          } else if (recType === 503) {
            const t = metaDecoder.decode(payload).trim();
            if (t) bookTitle = t;
          } else if (recType === 201 && payload.length >= 4) {
            coverOffset = new DataView(payload.buffer, payload.byteOffset, payload.byteLength).getUint32(0, false);
          }
          pos += recLen;
        }
      }
    }
  }

  // Collect all image records from firstImageIndex onward
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();
  const imageRecords = new Map<number, { bytes: Uint8Array; mime: string }>(); // 1-based recindex -> image
  let sequentialImgIdx = 1;

  for (let r = Math.max(1, firstImageIndex); r < numRecords; r++) {
    const rec = getRecord(r);
    if (rec.length < 16) continue;
    const mime = detectImageMimeFromBytes(rec);
    if (mime) {
      // MOBI recindex is 1-based offset from firstImageIndex (plus sequential fallback)
      const relativeOneBased = r - firstImageIndex + 1;
      imageRecords.set(relativeOneBased, { bytes: rec, mime });
      if (!imageRecords.has(sequentialImgIdx)) {
        imageRecords.set(sequentialImgIdx, { bytes: rec, mime });
      }
      sequentialImgIdx += 1;
    }
  }

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const num = parseInt(assetKey.replace(/^mobi-img:/, ''), 10);
    const imgData = imageRecords.get(num);
    if (!imgData) return null;
    const url = createObjectUrlFromBytes(imgData.bytes, imgData.mime, createdUrls);
    if (url) assetUrlCache.set(assetKey, url);
    return url || null;
  };

  // Decompress text records (PalmDOC LZ77 or uncompressed)
  const textChunks: Uint8Array[] = [];
  if (compression === 1 || compression === 2) {
    const maxRec = Math.min(textRecordCount, numRecords - 1);
    for (let r = 1; r <= maxRec; r++) {
      let rec = getRecord(r);
      if (rec.length === 0) continue;
      if (extraDataFlags !== 0) {
        rec = trimMobiTrailingEntries(rec, extraDataFlags);
      }
      textChunks.push(compression === 2 ? decompressPalmDocLz77(rec) : rec);
    }
  }

  const totalTextBytes = textChunks.reduce((sum, c) => sum + c.length, 0);
  if (totalTextBytes === 0 && imageRecords.size === 0) return null;

  const combinedTextBytes = new Uint8Array(totalTextBytes);
  let writePos = 0;
  for (const chunk of textChunks) {
    combinedTextBytes.set(chunk, writePos);
    writePos += chunk.length;
  }

  const decoderName = textEncoding === 1252 ? 'windows-1252' : 'utf-8';
  const rawHtml = totalTextBytes > 0
    ? new TextDecoder(decoderName, { fatal: false }).decode(combinedTextBytes)
    : '';

  const chapters: ParsedBookChapter[] = [];
  const usedImageNums = new Set<number>();

  const resolveMobiImgRef = (rawRef: string, el?: Element | null): { src: string; assetKey?: string } | null => {
    if (isSafeImageSrc(rawRef)) return { src: rawRef.trim() };
    const candidates = [
      el?.getAttribute('recindex') || '',
      el?.getAttribute('mediarecindex') || '',
      rawRef || '',
    ];
    for (const c of candidates) {
      if (!c) continue;
      // kindle:embed:0001 (base32 or hex/decimal) or recindex="00001"
      const kindleEmbed = c.match(/kindle:embed:([0-9a-zA-Z]+)/i);
      if (kindleEmbed) {
        const parsedBase32 = parseInt(kindleEmbed[1], 32);
        const parsedDec = parseInt(kindleEmbed[1], 10);
        const idx = imageRecords.has(parsedDec) ? parsedDec : parsedBase32;
        if (imageRecords.has(idx)) {
          usedImageNums.add(idx);
          return { src: '', assetKey: `mobi-img:${idx}` };
        }
      }
      const digits = c.match(/(\d+)/);
      if (digits) {
        const idx = parseInt(digits[1], 10);
        if (imageRecords.has(idx)) {
          usedImageNums.add(idx);
          return { src: '', assetKey: `mobi-img:${idx}` };
        }
      }
    }
    return null;
  };

  if (rawHtml.trim()) {
    // Split on <mbp:pagebreak/> markers into chapters
    const rawSections = rawHtml
      .split(/<mbp:pagebreak\s*\/?>/gi)
      .map((s) => s.trim())
      .filter(Boolean);

    const sectionsToParse = rawSections.length > 0 ? rawSections : [rawHtml];
    for (let s = 0; s < sectionsToParse.length; s++) {
      const { title: secTitle, blocks, plainText } = extractBlocksFromHtml(
        sectionsToParse[s],
        resolveMobiImgRef
      );
      if (!plainText && !blocks.some((b) => b.type === 'image')) continue;
      chapters.push({
        id: `mobi-ch-${chapters.length + 1}`,
        title: secTitle || `Section ${chapters.length + 1}`,
        content: plainText || `[Illustrated Section ${chapters.length + 1}]`,
        blocks,
        pageNumber: chapters.length + 1,
      });
    }
  }

  // If coverOffset was declared in EXTH and not yet rendered, prepend Cover
  let coverUrl: string | undefined;
  const coverRecIdx = coverOffset >= 0 ? coverOffset + 1 : 1;
  if (imageRecords.has(coverRecIdx)) {
    coverUrl = (await resolveAssetUrl(`mobi-img:${coverRecIdx}`)) || undefined;
    if (!usedImageNums.has(coverRecIdx) && coverUrl) {
      usedImageNums.add(coverRecIdx);
      chapters.unshift({
        id: 'mobi-cover',
        title: 'Cover',
        content: `${bookTitle} — Cover`,
        blocks: [{ type: 'image', src: coverUrl, assetKey: `mobi-img:${coverRecIdx}`, alt: `${bookTitle} Cover` }],
        pageNumber: 1,
      });
    }
  }

  // If HuffCDIC prevented HTML decoding (0 chapters) or unreferenced images exist, show extracted illustrations
  if (chapters.length === 0 && imageRecords.size > 0) {
    const galleryBlocks: BookContentBlock[] = [];
    const fallbackText = extractReadableStringsFromBinary(buffer);
    if (fallbackText) galleryBlocks.push(...textToBlocks(fallbackText));
    for (const idx of imageRecords.keys()) {
      galleryBlocks.push({ type: 'image', src: '', assetKey: `mobi-img:${idx}`, alt: `Illustration ${idx}` });
    }
    chapters.push({
      id: 'mobi-ch-1',
      title: bookTitle,
      content: fallbackText || `${bookTitle} (${imageRecords.size} Illustrations)`,
      blocks: galleryBlocks,
      pageNumber: 1,
    });
  }

  if (chapters.length === 0) return null;

  chapters.forEach((ch, idx) => {
    ch.pageNumber = idx + 1;
  });

  // Eagerly resolve Chapter 1 images
  for (const b of chapters[0].blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      const u = await resolveAssetUrl(b.assetKey);
      if (u) {
        b.src = u;
        if (!coverUrl) coverUrl = u;
      }
    }
  }

  const totalImages = countImagesInChapters(chapters);
  return {
    title: bookTitle,
    author: bookAuthor,
    format: formatLabel,
    extension: ext,
    coverUrl,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: {
      chapterCount: String(chapters.length),
      imageCount: String(totalImages),
    },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

// ============================================================================
// 4. DOCX / ODT / XPS / FB3 / Pages / CBZ / CBT Parsers with Full Inline Pictures
// ============================================================================

async function parseDocxBook(
  zip: JSZip,
  entries: string[],
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument> {
  const lookup = buildZipLookup(entries);
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();
  const relMap = new Map<string, string>();

  // Parse word/_rels/document.xml.rels for embedded picture relationships
  const relsEntry = findZipEntry(lookup, '', 'word/_rels/document.xml.rels');
  if (relsEntry && zip.files[relsEntry]) {
    const relsXml = await zip.files[relsEntry].async('string');
    const relRegex = /<Relationship\b([^>]+)\/?>/gi;
    let rm: RegExpExecArray | null;
    while ((rm = relRegex.exec(relsXml)) !== null) {
      const attrs = rm[1];
      const id = attrs.match(/\bId\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      const target = attrs.match(/\bTarget\s*=\s*["']([^"']+)["']/i)?.[1] || '';
      if (id && target) {
        const zipTarget = findZipEntry(lookup, 'word/document.xml', target);
        if (zipTarget) relMap.set(id, zipTarget);
      }
    }
  }

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const entry = zip.files[assetKey];
    if (!entry || entry.dir) return null;
    const bytes = await entry.async('uint8array');
    const mime = detectImageMimeFromBytes(bytes, assetKey) || 'image/png';
    const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
    if (url) assetUrlCache.set(assetKey, url);
    return url || null;
  };

  const docXml = await zip.files['word/document.xml'].async('string');
  const blocks: BookContentBlock[] = [];

  if (typeof DOMParser !== 'undefined') {
    const xmlDoc = new DOMParser().parseFromString(docXml, 'application/xml');
    const body = xmlDoc.getElementsByTagNameNS('*', 'body')[0] || xmlDoc.documentElement;
    if (body) {
      for (let i = 0; i < body.children.length; i++) {
        const child = body.children[i];
        const tag = child.localName.toLowerCase();
        if (tag === 'p') {
          // Collect paragraph text
          const tNodes = child.getElementsByTagNameNS('*', 't');
          let pText = '';
          for (let t = 0; t < tNodes.length; t++) pText += tNodes[t].textContent || '';
          pText = pText.trim();

          // Check heading style
          const pStyle = child.getElementsByTagNameNS('*', 'pStyle')[0];
          const styleVal = (pStyle?.getAttribute('w:val') || pStyle?.getAttribute('val') || '').toLowerCase();
          if (pText) {
            if (styleVal.includes('heading1') || styleVal === 'title') {
              blocks.push({ type: 'heading', level: 1, text: pText });
            } else if (styleVal.includes('heading2') || styleVal === 'subtitle') {
              blocks.push({ type: 'heading', level: 2, text: pText });
            } else if (styleVal.includes('heading')) {
              blocks.push({ type: 'heading', level: 3, text: pText });
            } else {
              blocks.push({ type: 'paragraph', text: pText });
            }
          }

          // Collect inline pictures (<a:blip r:embed="rIdX"/> or <v:imagedata r:id="rIdX"/>)
          const blips = child.getElementsByTagNameNS('*', 'blip');
          for (let b = 0; b < blips.length; b++) {
            const rId =
              blips[b].getAttribute('r:embed') ||
              blips[b].getAttributeNS?.('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'embed') ||
              blips[b].getAttribute('embed') ||
              '';
            const zipTarget = relMap.get(rId);
            if (zipTarget) {
              blocks.push({ type: 'image', src: '', assetKey: zipTarget, alt: 'Embedded Picture' });
            }
          }
          const vImages = child.getElementsByTagNameNS('*', 'imagedata');
          for (let v = 0; v < vImages.length; v++) {
            const rId =
              vImages[v].getAttribute('r:id') ||
              vImages[v].getAttributeNS?.('http://schemas.openxmlformats.org/officeDocument/2006/relationships', 'id') ||
              '';
            const zipTarget = relMap.get(rId);
            if (zipTarget) {
              blocks.push({ type: 'image', src: '', assetKey: zipTarget, alt: 'Embedded Picture' });
            }
          }
        } else if (tag === 'tbl') {
          const rows: string[][] = [];
          const trs = child.getElementsByTagNameNS('*', 'tr');
          for (let r = 0; r < trs.length; r++) {
            const cells: string[] = [];
            const tcs = trs[r].getElementsByTagNameNS('*', 'tc');
            for (let c = 0; c < tcs.length; c++) {
              const txt = (tcs[c].textContent || '').replace(/\s+/g, ' ').trim();
              cells.push(txt);
            }
            if (cells.some(Boolean)) rows.push(cells);
          }
          if (rows.length > 0) blocks.push({ type: 'table', rows });
        }
      }
    }
  }

  // Fallback if XML parsing yielded nothing
  if (blocks.length === 0) {
    const plain = docXml
      .replace(/<\/w:p>/g, '\n\n')
      .replace(/<w:tab\/>/g, '\t')
      .replace(/<w:br\/>/g, '\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    blocks.push(...textToBlocks(plain));
    for (const imgPath of entries.filter((e) => /^word\/media\//i.test(e) && isImagePath(e))) {
      blocks.push({ type: 'image', src: '', assetKey: imgPath, alt: imgPath.split('/').pop() });
    }
  }

  const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
  // Eagerly resolve first chapter images
  for (const b of chapters[0].blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      b.src = (await resolveAssetUrl(b.assetKey)) || '';
    }
  }
  const totalImages = countImagesInChapters(chapters);

  return {
    title: cleanBaseTitle,
    author: 'Word Document',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: { imageCount: String(totalImages) },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

async function parseOdtBook(
  zip: JSZip,
  entries: string[],
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument> {
  const lookup = buildZipLookup(entries);
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const entry = zip.files[assetKey];
    if (!entry || entry.dir) return null;
    const bytes = await entry.async('uint8array');
    const mime = detectImageMimeFromBytes(bytes, assetKey) || 'image/png';
    const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
    if (url) assetUrlCache.set(assetKey, url);
    return url || null;
  };

  const contentXml = await zip.files['content.xml'].async('string');
  const blocks: BookContentBlock[] = [];

  if (typeof DOMParser !== 'undefined') {
    const xmlDoc = new DOMParser().parseFromString(contentXml, 'application/xml');
    const officeText = xmlDoc.getElementsByTagNameNS('*', 'text')[0] || xmlDoc.documentElement;
    if (officeText) {
      const walkOdt = (el: Element) => {
        const tag = el.localName.toLowerCase();
        if (tag === 'h') {
          const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (text) blocks.push({ type: 'heading', level: 2, text });
          return;
        }
        if (tag === 'p') {
          const text = (el.textContent || '').replace(/\s+/g, ' ').trim();
          if (text) blocks.push({ type: 'paragraph', text });
          const imgs = el.getElementsByTagNameNS('*', 'image');
          for (let i = 0; i < imgs.length; i++) {
            const href =
              imgs[i].getAttribute('xlink:href') ||
              imgs[i].getAttributeNS?.('http://www.w3.org/1999/xlink', 'href') ||
              imgs[i].getAttribute('href') ||
              '';
            const zipTarget = findZipEntry(lookup, '', href);
            if (zipTarget) blocks.push({ type: 'image', src: '', assetKey: zipTarget, alt: 'Picture' });
          }
          return;
        }
        if (tag === 'image') {
          const href =
            el.getAttribute('xlink:href') ||
            el.getAttributeNS?.('http://www.w3.org/1999/xlink', 'href') ||
            el.getAttribute('href') ||
            '';
          const zipTarget = findZipEntry(lookup, '', href);
          if (zipTarget) blocks.push({ type: 'image', src: '', assetKey: zipTarget, alt: 'Picture' });
          return;
        }
        for (let i = 0; i < el.children.length; i++) walkOdt(el.children[i]);
      };
      for (let i = 0; i < officeText.children.length; i++) walkOdt(officeText.children[i]);
    }
  }

  if (blocks.length === 0) {
    const text = contentXml
      .replace(/<\/text:p>/g, '\n\n')
      .replace(/<\/text:h>/g, '\n\n')
      .replace(/<[^>]+>/g, '')
      .replace(/\n{3,}/g, '\n\n')
      .trim();
    blocks.push(...textToBlocks(text));
    for (const imgPath of entries.filter((e) => /^Pictures\//i.test(e) && isImagePath(e))) {
      blocks.push({ type: 'image', src: '', assetKey: imgPath, alt: imgPath.split('/').pop() });
    }
  }

  const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
  for (const b of chapters[0].blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      b.src = (await resolveAssetUrl(b.assetKey)) || '';
    }
  }
  const totalImages = countImagesInChapters(chapters);

  return {
    title: cleanBaseTitle,
    author: 'OpenDocument',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: { imageCount: String(totalImages) },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

async function parseXpsBook(
  zip: JSZip,
  entries: string[],
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument | null> {
  const lookup = buildZipLookup(entries);
  const createdUrls: string[] = [];
  const assetUrlCache = new Map<string, string>();

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    if (assetUrlCache.has(assetKey)) return assetUrlCache.get(assetKey) || null;
    const entry = zip.files[assetKey];
    if (!entry || entry.dir) return null;
    const bytes = await entry.async('uint8array');
    const mime = detectImageMimeFromBytes(bytes, assetKey) || 'image/png';
    const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
    if (url) assetUrlCache.set(assetKey, url);
    return url || null;
  };

  const pageFiles = entries
    .filter((e) => /\.fpage$/i.test(e))
    .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));

  if (pageFiles.length === 0) return null;

  const chapters: ParsedBookChapter[] = [];
  for (let i = 0; i < pageFiles.length; i++) {
    const pageXml = await zip.files[pageFiles[i]].async('string');
    const blocks: BookContentBlock[] = [];
    const textLines: string[] = [];

    const glyphRegex = /UnicodeString\s*=\s*["']([^"']+)["']/gi;
    let gm: RegExpExecArray | null;
    while ((gm = glyphRegex.exec(pageXml)) !== null) {
      if (gm[1].trim()) textLines.push(gm[1].trim());
    }
    if (textLines.length > 0) {
      blocks.push({ type: 'paragraph', text: textLines.join(' ') });
    }

    const imgRegex = /ImageSource\s*=\s*["']([^"']+)["']/gi;
    let im: RegExpExecArray | null;
    const seen = new Set<string>();
    while ((im = imgRegex.exec(pageXml)) !== null) {
      const target = findZipEntry(lookup, pageFiles[i], im[1]);
      if (target && !seen.has(target)) {
        seen.add(target);
        blocks.push({ type: 'image', src: '', assetKey: target, alt: `Page ${i + 1} Image` });
      }
    }

    const plainText = blocksToPlainText(blocks);
    if (plainText || blocks.length > 0) {
      chapters.push({
        id: `xps-p-${i + 1}`,
        title: `Page ${i + 1}`,
        content: plainText || `[Page ${i + 1}]`,
        blocks,
        pageNumber: i + 1,
      });
    }
  }

  if (chapters.length === 0) return null;

  for (const b of chapters[0].blocks) {
    if (b.type === 'image' && !b.src && b.assetKey) {
      b.src = (await resolveAssetUrl(b.assetKey)) || '';
    }
  }
  const totalImages = countImagesInChapters(chapters);

  return {
    title: cleanBaseTitle,
    author: 'XPS Document',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: { pageCount: String(chapters.length), imageCount: String(totalImages) },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      assetUrlCache.clear();
    },
  };
}

// Pure-TS POSIX/USTAR TAR parser for .cbt Comic Book TAR archives
function parseTarEntries(buffer: ArrayBuffer): Array<{ name: string; bytes: Uint8Array }> {
  const bytes = new Uint8Array(buffer);
  const out: Array<{ name: string; bytes: Uint8Array }> = [];
  const decoder = new TextDecoder('utf-8', { fatal: false });
  let offset = 0;

  while (offset + 512 <= bytes.length) {
    const header = bytes.subarray(offset, offset + 512);
    // Two zero blocks mark end of archive
    let allZero = true;
    for (let i = 0; i < 512; i++) {
      if (header[i] !== 0) {
        allZero = false;
        break;
      }
    }
    if (allZero) break;

    const nameRaw = decoder.decode(header.subarray(0, 100)).replace(/\0.*$/, '').trim();
    const sizeOctal = decoder.decode(header.subarray(124, 136)).replace(/\0.*$/, '').trim();
    const size = parseInt(sizeOctal, 8) || 0;
    const typeFlag = header[156];
    const prefix = decoder.decode(header.subarray(345, 500)).replace(/\0.*$/, '').trim();
    const fullName = prefix ? `${prefix}/${nameRaw}` : nameRaw;

    const dataStart = offset + 512;
    const dataEnd = dataStart + size;
    if ((typeFlag === 0 || typeFlag === 48) && size > 0 && dataEnd <= bytes.length) {
      out.push({ name: fullName, bytes: bytes.subarray(dataStart, dataEnd) });
    }
    offset = dataStart + Math.ceil(size / 512) * 512;
  }
  return out;
}

// ============================================================================
// 5. RTF Parser with Embedded \pngblip / \jpegblip Picture Extraction
// ============================================================================

function parseRtfWithImages(
  rawRtf: string,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): ParsedBookDocument {
  const createdUrls: string[] = [];
  const extractedImages: Array<{ placeholder: string; url: string }> = [];

  // Extract {\pict ...} groups containing \pngblip or \jpegblip hex streams
  let processed = '';
  let idx = 0;
  let imgCounter = 0;

  while (idx < rawRtf.length) {
    const pictPos = rawRtf.indexOf('{\\pict', idx);
    if (pictPos === -1) {
      processed += rawRtf.slice(idx);
      break;
    }
    processed += rawRtf.slice(idx, pictPos);

    // Find matching closing brace for {\pict ...}
    let depth = 0;
    let endPos = pictPos;
    while (endPos < rawRtf.length) {
      if (rawRtf[endPos] === '{' && rawRtf[endPos - 1] !== '\\') depth++;
      else if (rawRtf[endPos] === '}' && rawRtf[endPos - 1] !== '\\') {
        depth--;
        if (depth === 0) {
          endPos++;
          break;
        }
      }
      endPos++;
    }

    const pictGroup = rawRtf.slice(pictPos, endPos);
    const isPng = /\\pngblip\b/i.test(pictGroup);
    const isJpeg = /\\jpegblip\b/i.test(pictGroup);

    if (isPng || isJpeg) {
      // Strip header control words and collect hex nibbles
      const withoutGroups = pictGroup.replace(/\{\\\*[^}]*\}/g, '');
      const lastSpaceOrCtrl = withoutGroups.replace(/\\[a-z]+-?\d* ?/gi, ' ').replace(/[{}]/g, '');
      const hex = lastSpaceOrCtrl.replace(/[^0-9a-fA-F]/g, '');
      if (hex.length >= 64) {
        const imgBytes = new Uint8Array(Math.floor(hex.length / 2));
        for (let b = 0; b < imgBytes.length; b++) {
          imgBytes[b] = parseInt(hex.slice(b * 2, b * 2 + 2), 16);
        }
        const mime = detectImageMimeFromBytes(imgBytes) || (isPng ? 'image/png' : 'image/jpeg');
        const url = createObjectUrlFromBytes(imgBytes, mime, createdUrls);
        if (url) {
          imgCounter += 1;
          const placeholder = `[[LEAFFUSE_RTF_IMG_${imgCounter}]]`;
          extractedImages.push({ placeholder, url });
          processed += `\n\n${placeholder}\n\n`;
        }
      }
    }

    idx = endPos;
  }

  const plainWithTokens = stripRtfToText(processed);
  const blocks: BookContentBlock[] = [];
  const imgLookup = new Map(extractedImages.map((item) => [item.placeholder, item.url]));

  for (const para of plainWithTokens.split(/\n{2,}/)) {
    const trimmed = para.trim();
    if (!trimmed) continue;
    const tokenMatch = trimmed.match(/^\[\[LEAFFUSE_RTF_IMG_(\d+)\]\]$/);
    if (tokenMatch && imgLookup.has(trimmed)) {
      blocks.push({ type: 'image', src: imgLookup.get(trimmed)!, alt: `Picture ${tokenMatch[1]}` });
    } else {
      blocks.push({ type: 'paragraph', text: trimmed.replace(/\[\[LEAFFUSE_RTF_IMG_\d+\]\]/g, '').trim() });
    }
  }

  const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
  const totalImages = countImagesInChapters(chapters);

  return {
    title: cleanBaseTitle,
    author: 'RTF Document',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: { imageCount: String(totalImages) },
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
    },
  };
}

// ============================================================================
// 6. MHTML / MHT Web Archive Parser with MIME Embedded Images
// ============================================================================

function decodeQuotedPrintable(input: string): string {
  return input
    .replace(/=\r?\n/g, '')
    .replace(/=([0-9A-Fa-f]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)));
}

function parseMhtmlBook(
  rawText: string,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): ParsedBookDocument {
  const createdUrls: string[] = [];
  const boundaryMatch = rawText.match(/boundary\s*=\s*"?([^";\r\n]+)"?/i);
  if (!boundaryMatch) {
    const { title, blocks, plainText } = extractBlocksFromHtml(rawText, (ref) =>
      isSafeImageSrc(ref) ? { src: ref.trim() } : null
    );
    const chapters = chunkBlocksIntoChapters(blocks, title || cleanBaseTitle);
    return {
      title: title || cleanBaseTitle,
      author: 'Web Archive',
      format: formatLabel,
      extension: ext,
      totalImages: countImagesInChapters(chapters),
      chapters,
      fullText: plainText,
      metadata: {},
    };
  }

  const boundary = boundaryMatch[1];
  const parts = rawText.split(`--${boundary}`);
  const resourceMap = new Map<string, string>();
  let mainHtml = '';

  for (const part of parts) {
    const splitIdx = part.search(/\r?\n\r?\n/);
    if (splitIdx === -1) continue;
    const headerStr = part.slice(0, splitIdx);
    const bodyStr = part.slice(splitIdx).replace(/^\r?\n\r?\n/, '').trim();
    const contentType = headerStr.match(/Content-Type:\s*([^\r\n;]+)/i)?.[1]?.trim().toLowerCase() || '';
    const encoding = headerStr.match(/Content-Transfer-Encoding:\s*([^\r\n;]+)/i)?.[1]?.trim().toLowerCase() || '';
    const location = headerStr.match(/Content-Location:\s*([^\r\n]+)/i)?.[1]?.trim() || '';
    const contentId = headerStr.match(/Content-ID:\s*<?([^>\r\n]+)>?/i)?.[1]?.trim() || '';

    if (contentType.includes('text/html') && !mainHtml) {
      mainHtml = encoding === 'quoted-printable'
        ? decodeQuotedPrintable(bodyStr)
        : encoding === 'base64'
        ? new TextDecoder('utf-8', { fatal: false }).decode(base64ToUint8Array(bodyStr))
        : bodyStr;
    } else if (contentType.startsWith('image/') && encoding === 'base64') {
      const bytes = base64ToUint8Array(bodyStr);
      const mime = detectImageMimeFromBytes(bytes, location) || contentType;
      const url = createObjectUrlFromBytes(bytes, mime, createdUrls);
      if (url) {
        if (location) {
          resourceMap.set(location, url);
          resourceMap.set(location.split('/').pop() || location, url);
        }
        if (contentId) {
          resourceMap.set(`cid:${contentId}`, url);
          resourceMap.set(contentId, url);
        }
      }
    }
  }

  const { title, blocks, plainText } = extractBlocksFromHtml(mainHtml || rawText, (ref) => {
    if (!ref) return null;
    if (isSafeImageSrc(ref)) return { src: ref.trim() };
    const found =
      resourceMap.get(ref) ||
      resourceMap.get(ref.replace(/^cid:/i, '')) ||
      resourceMap.get(ref.split('/').pop() || '');
    if (found) return { src: found };
    return null;
  });

  const chapters = chunkBlocksIntoChapters(blocks, title || cleanBaseTitle);
  const totalImages = countImagesInChapters(chapters);

  return {
    title: title || cleanBaseTitle,
    author: 'Web Archive',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: plainText,
    metadata: { imageCount: String(totalImages) },
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
    },
  };
}

// ============================================================================
// 7. Markdown Parser with Inline Data-Image Support
// ============================================================================

function parseMarkdownBook(
  rawText: string,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): ParsedBookDocument {
  const lines = rawText.replace(/\r\n/g, '\n').split('\n');
  const blocks: BookContentBlock[] = [];
  let paraBuf: string[] = [];
  let inCode = false;
  let codeBuf: string[] = [];

  const flushPara = () => {
    const text = paraBuf.join(' ').trim();
    paraBuf = [];
    if (text) blocks.push({ type: 'paragraph', text });
  };

  for (const line of lines) {
    if (line.trim().startsWith('```')) {
      flushPara();
      if (inCode) {
        blocks.push({ type: 'code', text: codeBuf.join('\n') });
        codeBuf = [];
        inCode = false;
      } else {
        inCode = true;
      }
      continue;
    }
    if (inCode) {
      codeBuf.push(line);
      continue;
    }
    const trimmed = line.trim();
    if (!trimmed) {
      flushPara();
      continue;
    }
    // Markdown image: ![alt](data:image/...)
    const imgMatch = trimmed.match(/^!\[([^\]]*)\]\(([^)]+)\)$/);
    if (imgMatch && isSafeImageSrc(imgMatch[2])) {
      flushPara();
      blocks.push({ type: 'image', src: imgMatch[2].trim(), alt: imgMatch[1] || 'Image' });
      continue;
    }
    const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
    if (headingMatch) {
      flushPara();
      const lvl = Math.min(4, headingMatch[1].length) as 1 | 2 | 3 | 4;
      blocks.push({ type: 'heading', level: lvl, text: headingMatch[2].trim() });
      continue;
    }
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      flushPara();
      blocks.push({ type: 'hr' });
      continue;
    }
    if (trimmed.startsWith('> ')) {
      flushPara();
      blocks.push({ type: 'blockquote', text: trimmed.slice(2).trim() });
      continue;
    }
    paraBuf.push(trimmed);
  }
  flushPara();

  const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
  const totalImages = countImagesInChapters(chapters);

  return {
    title: cleanBaseTitle,
    author: 'Markdown',
    format: formatLabel,
    extension: ext,
    totalImages,
    chapters,
    fullText: chapters.map((c) => c.content).join('\n\n'),
    metadata: { imageCount: String(totalImages) },
  };
}

// ============================================================================
// 8. Lazy On-Demand HD PDF Reader (Never Freezes on 100+ Page PDFs)
// ============================================================================

async function parsePdfBook(
  blob: Blob,
  cleanBaseTitle: string,
  ext: string,
  formatLabel: string
): Promise<ParsedBookDocument> {
  const createdUrls: string[] = [];
  const pageUrlCache = new Map<string, string>();

  let pdfDoc: any = getSharedPdfProxy(blob);
  let ownsPdfDoc = false;

  if (!pdfDoc) {
    const ab = await blob.arrayBuffer();
    const polyWorker = createPolyfilledPdfWorker(pdfWorkerUrl);
    const loadingTask = pdfjsLib.getDocument({
      data: new Uint8Array(ab),
      worker: polyWorker ?? undefined,
    } as any);
    pdfDoc = await loadingTask.promise;
    ownsPdfDoc = true;
  }

  const pageCount: number = pdfDoc.numPages || 1;
  const pageTextCache = new Map<number, string>();

  const renderPageToBlobUrl = async (pageNum: number): Promise<string | null> => {
    const key = `pdf-page:${pageNum}`;
    if (pageUrlCache.has(key)) return pageUrlCache.get(key) || null;
    if (typeof document === 'undefined') return null;
    try {
      const page = await pdfDoc.getPage(pageNum);
      const baseViewport = page.getViewport({ scale: 1 });
      const targetWidth = Math.min(1400, Math.max(960, baseViewport.width * 1.6));
      const scale = Math.min(2.2, targetWidth / Math.max(1, baseViewport.width));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      await page.render({ canvasContext: ctx, viewport }).promise;

      // Also extract page text lazily for Read Aloud TTS
      if (!pageTextCache.has(pageNum)) {
        try {
          const tc = await page.getTextContent();
          const txt = (tc.items || []).map((it: any) => it.str || '').join(' ').replace(/\s+/g, ' ').trim();
          pageTextCache.set(pageNum, txt);
        } catch {}
      }

      const blobOut: Blob | null = await new Promise((resolve) =>
        canvas.toBlob((b) => resolve(b), 'image/jpeg', 0.92)
      );
      canvas.width = 0;
      canvas.height = 0;
      if (!blobOut) return null;
      const url = URL.createObjectURL(blobOut);
      createdUrls.push(url);
      pageUrlCache.set(key, url);
      return url;
    } catch (err) {
      console.warn('BookReader PDF lazy page render error:', err);
      return null;
    }
  };

  const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
    const pageNum = parseInt(assetKey.replace(/^pdf-page:/, ''), 10);
    if (!Number.isFinite(pageNum) || pageNum < 1 || pageNum > pageCount) return null;
    return renderPageToBlobUrl(pageNum);
  };

  const chapters: ParsedBookChapter[] = [];
  for (let p = 1; p <= pageCount; p++) {
    chapters.push({
      id: `pdf-page-${p}`,
      title: `Page ${p} of ${pageCount}`,
      content: `Page ${p}`,
      blocks: [{ type: 'image', src: '', assetKey: `pdf-page:${p}`, alt: `Page ${p}` }],
      pageNumber: p,
    });
  }

  // Render Page 1 eagerly so it opens immediately
  const firstPageUrl = await renderPageToBlobUrl(1);
  if (firstPageUrl && chapters[0]?.blocks[0]?.type === 'image') {
    chapters[0].blocks[0].src = firstPageUrl;
    if (pageTextCache.get(1)) chapters[0].content = pageTextCache.get(1)!;
  }

  return {
    title: cleanBaseTitle,
    author: 'PDF Document',
    format: formatLabel,
    extension: ext,
    coverUrl: firstPageUrl || undefined,
    totalImages: pageCount,
    chapters,
    fullText: pageTextCache.get(1) || cleanBaseTitle,
    metadata: { pageCount: String(pageCount), imageCount: String(pageCount) },
    resolveAssetUrl,
    dispose: () => {
      for (const u of createdUrls) {
        try {
          URL.revokeObjectURL(u);
        } catch {}
      }
      createdUrls.length = 0;
      pageUrlCache.clear();
      if (ownsPdfDoc && pdfDoc?.destroy) {
        try {
          void pdfDoc.destroy();
        } catch {}
      }
    },
  };
}

// ============================================================================
// 9. Text Strippers & Block/Chapter Chunking Helpers
// ============================================================================

function stripRtfToText(rtf: string): string {
  return rtf
    .replace(/\{\\\*(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\{\\fonttbl(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\{\\colortbl(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\{\\stylesheet(?:[^{}]|\{[^{}]*\})*\}/g, '')
    .replace(/\\par[d]?/g, '\n\n')
    .replace(/\\line/g, '\n')
    .replace(/\\tab/g, '\t')
    .replace(/\\'([0-9a-fA-F]{2})/g, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
    .replace(/\\[a-z]+-?\d* ?/gi, '')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function stripLatexToText(tex: string): string {
  return tex
    .replace(/%.*$/gm, '')
    .replace(/\\(section|subsection|subsubsection|chapter)\*?\{([^}]*)\}/g, '\n\n$2\n')
    .replace(/\\(textbf|textit|emph|underline)\{([^}]*)\}/g, '$2')
    .replace(/\\begin\{[^}]*\}|\\end\{[^}]*\}/g, '\n')
    .replace(/\\[a-zA-Z]+\*?(\[[^\]]*\])?(\{([^}]*)\})?/g, (_, __, ___, inner) => inner || ' ')
    .replace(/[{}]/g, '')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function extractReadableStringsFromBinary(buffer: ArrayBuffer): string {
  const bytes = new Uint8Array(buffer);
  const decoderUtf8 = new TextDecoder('utf-8', { fatal: false });
  const raw = decoderUtf8.decode(bytes);

  if (/<(html|body|p|div|section|chapter|book|text)[^>]*>/i.test(raw)) {
    const cleaned = stripHtmlToReadableText(raw);
    if (cleaned.length > 80) return cleaned;
  }

  const chunks: string[] = [];
  let current = '';
  for (let i = 0; i < raw.length; i++) {
    const code = raw.charCodeAt(i);
    const isPrintable =
      code === 9 ||
      code === 10 ||
      code === 13 ||
      (code >= 32 && code <= 126) ||
      (code >= 160 && code <= 55295);
    if (isPrintable && code !== 65533) {
      current += raw[i];
    } else {
      if (current.trim().length >= 24) {
        chunks.push(current.trim());
      }
      current = '';
    }
  }
  if (current.trim().length >= 24) chunks.push(current.trim());

  return chunks
    .filter((line) => /[a-zA-Z]{3,}/.test(line))
    .join('\n\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function chunkBlocksIntoChapters(blocks: BookContentBlock[], fallbackTitle: string): ParsedBookChapter[] {
  if (blocks.length === 0) {
    return [
      {
        id: 'sec-1',
        title: fallbackTitle,
        content: '(No readable content extracted from file.)',
        blocks: [{ type: 'paragraph', text: '(No readable content extracted from file.)' }],
        pageNumber: 1,
      },
    ];
  }

  const chapters: ParsedBookChapter[] = [];
  let currentBlocks: BookContentBlock[] = [];
  let currentChars = 0;
  let currentTitle = fallbackTitle;

  const flushChapter = () => {
    if (currentBlocks.length === 0) return;
    const plainText = blocksToPlainText(currentBlocks);
    chapters.push({
      id: `sec-${chapters.length + 1}`,
      title:
        chapters.length === 0 && currentTitle === fallbackTitle
          ? fallbackTitle
          : currentTitle || `${fallbackTitle} — Section ${chapters.length + 1}`,
      content: plainText || `[Illustrated Section ${chapters.length + 1}]`,
      blocks: currentBlocks,
      pageNumber: chapters.length + 1,
    });
    currentBlocks = [];
    currentChars = 0;
  };

  for (const b of blocks) {
    if (b.type === 'heading' && b.level <= 2 && currentBlocks.length > 0 && currentChars > 400) {
      flushChapter();
      currentTitle = b.text.slice(0, 85);
    }
    currentBlocks.push(b);
    if ('text' in b) currentChars += b.text.length;
    else if (b.type === 'image') currentChars += 350;

    if (currentChars >= 3600) {
      flushChapter();
      currentTitle = `${fallbackTitle} — Section ${chapters.length + 1}`;
    }
  }
  flushChapter();

  return chapters;
}

function chunkIntoChapters(text: string, fallbackTitle: string): ParsedBookChapter[] {
  const normalized = text.replace(/\r\n/g, '\n').trim();
  if (!normalized) {
    return [
      {
        id: 'ch-1',
        title: fallbackTitle,
        content: '(No readable text extracted from file.)',
        blocks: [{ type: 'paragraph', text: '(No readable text extracted from file.)' }],
        pageNumber: 1,
      },
    ];
  }

  const chapterRegex = /(?:^|\n)(Chapter\s+\d+[^\n]*|CHAPTER\s+[IVXLC0-9]+[^\n]*|Part\s+\d+[^\n]*)/g;
  const matches = Array.from(normalized.matchAll(chapterRegex));

  if (matches.length >= 2) {
    const chapters: ParsedBookChapter[] = [];
    for (let i = 0; i < matches.length; i++) {
      const start = matches[i].index ?? 0;
      const end = i + 1 < matches.length ? (matches[i + 1].index ?? normalized.length) : normalized.length;
      const slice = normalized.slice(start, end).trim();
      const firstLine = slice.split('\n')[0]?.trim() || `Chapter ${i + 1}`;
      chapters.push({
        id: `ch-${i + 1}`,
        title: firstLine.slice(0, 80),
        content: slice,
        blocks: textToBlocks(slice),
        pageNumber: i + 1,
      });
    }
    return chapters;
  }

  const pageSize = 2800;
  const chapters: ParsedBookChapter[] = [];
  let cursor = 0;
  let idx = 1;
  while (cursor < normalized.length) {
    let end = Math.min(normalized.length, cursor + pageSize);
    if (end < normalized.length) {
      const nextBreak = normalized.lastIndexOf('\n\n', end);
      if (nextBreak > cursor + 800) end = nextBreak;
    }
    const slice = normalized.slice(cursor, end).trim();
    chapters.push({
      id: `sec-${idx}`,
      title: `${fallbackTitle} — Section ${idx}`,
      content: slice,
      blocks: textToBlocks(slice),
      pageNumber: idx,
    });
    cursor = end;
    idx += 1;
  }
  return chapters;
}

// ============================================================================
// Master Universal Book File Entry Point
// ============================================================================

function isLikelyBinaryBytes(bytes: Uint8Array): boolean {
  const sampleLen = Math.min(bytes.length, 4096);
  if (sampleLen === 0) return false;
  // ZIP, RAR, 7z, GZIP signatures
  if (bytes.length >= 4 && bytes[0] === 0x50 && bytes[1] === 0x4b && (bytes[2] === 0x03 || bytes[2] === 0x05 || bytes[2] === 0x07)) return true;
  if (bytes.length >= 4 && bytes[0] === 0x52 && bytes[1] === 0x61 && bytes[2] === 0x72 && bytes[3] === 0x21) return true;
  if (bytes.length >= 2 && bytes[0] === 0x1f && bytes[1] === 0x8b) return true;
  let controlCount = 0;
  for (let i = 0; i < sampleLen; i++) {
    const b = bytes[i];
    if (b === 0) return true;
    if (b < 32 && b !== 9 && b !== 10 && b !== 13) controlCount++;
  }
  return controlCount / sampleLen > 0.08;
}

export async function parseUniversalBookFile(
  file: File | Blob,
  fileName: string,
  depth = 0
): Promise<ParsedBookDocument> {
  const ext = getFileExtension(fileName);
  const formatMeta = UNIVERSAL_READER_FORMATS.find((f) => f.ext === ext);
  const formatLabel = formatMeta?.label || (ext ? ext.slice(1).toUpperCase() : 'Document');
  const cleanBaseTitle = fileName
    .replace(/\.(fb2|epub|mobi|azw3?|cbz|pdf)\.zip$/i, '')
    .replace(/\.[^.]+$/, '');

  // 1. PDF (Fast lazy per-page HD rendering)
  if (ext === '.pdf') {
    try {
      return await parsePdfBook(file as Blob, cleanBaseTitle, '.pdf', 'Adobe PDF');
    } catch (err) {
      console.error('PDF book reader parse error:', err);
    }
  }

  // 1B. Multi-page Scanned TIFF Books (.tif, .tiff)
  if (ext === '.tif' || ext === '.tiff') {
    const pages = await decodeTiffToPngPages(file as Blob);
    const createdUrls: string[] = [];
    const chapters: ParsedBookChapter[] = pages.map((page, idx) => {
      const url = typeof URL !== 'undefined' && typeof URL.createObjectURL === 'function'
        ? URL.createObjectURL(page.blob)
        : '';
      if (url) createdUrls.push(url);
      return {
        id: `tiff-${idx + 1}`,
        title: `Page ${idx + 1}`,
        content: `[Scanned TIFF Page ${idx + 1} — ${page.width}×${page.height}]`,
        blocks: [{ type: 'image', src: url, alt: `Page ${idx + 1}` }],
        pageNumber: idx + 1,
      };
    });
    return {
      title: cleanBaseTitle,
      author: 'Multi-Page TIFF Scan',
      format: formatLabel,
      extension: ext,
      coverUrl: chapters[0]?.blocks[0]?.type === 'image' ? chapters[0].blocks[0].src : undefined,
      totalImages: chapters.length,
      chapters,
      fullText: chapters.map((c) => c.content).join('\n'),
      metadata: { pageCount: String(chapters.length), imageCount: String(chapters.length) },
      dispose: () => {
        for (const u of createdUrls) {
          try { URL.revokeObjectURL(u); } catch {}
        }
      },
    };
  }

  // 1C. Spreadsheets & Presentations directly opened in Book Reader
  if (['.xlsx', '.xlsm', '.xlsb', '.ods', '.ots', '.fods'].includes(ext)) {
    const parsed = await parseSpreadsheetFile(file as Blob);
    const chapters: ParsedBookChapter[] = parsed.sheets.map((sheet, idx) => ({
      id: `sheet-${idx + 1}`,
      title: sheet.name,
      content: parsed.extractedPages[idx] || sheet.name,
      blocks: [
        { type: 'heading', level: 2, text: sheet.name },
        { type: 'table', rows: sheet.rows },
      ],
      pageNumber: idx + 1,
    }));
    return {
      title: cleanBaseTitle,
      author: 'Spreadsheet Workbook',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chapters.length > 0 ? chapters : chunkIntoChapters(parsed.textContent, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: { sheets: String(parsed.sheets.length) },
    };
  }

  if (['.pptx', '.ppsx', '.potx', '.pptm', '.odp', '.otp', '.fodp', '.sxi', '.key'].includes(ext)) {
    const parsed = await parsePresentationFile(file as Blob);
    const chapters: ParsedBookChapter[] = parsed.slides.map((slide, idx) => ({
      id: `slide-${idx + 1}`,
      title: slide.title || `Slide ${idx + 1}`,
      content: parsed.extractedPages[idx] || slide.title,
      blocks: [
        { type: 'heading', level: 2, text: slide.title || `Slide ${idx + 1}` },
        ...(slide.lines.length > 0 ? [{ type: 'list' as const, ordered: false, items: slide.lines }] : []),
        ...(slide.images || []).map((src, imgIdx) => ({
          type: 'image' as const,
          src,
          alt: `Slide ${idx + 1} Image ${imgIdx + 1}`,
        })),
      ],
      pageNumber: idx + 1,
    }));
    const firstImg = parsed.slides.flatMap((s) => s.images || [])[0];
    const totalImages = parsed.slides.reduce((sum, s) => sum + (s.images?.length || 0), 0);
    return {
      title: cleanBaseTitle,
      author: 'Slide Presentation',
      format: formatLabel,
      extension: ext,
      coverUrl: firstImg,
      totalImages,
      chapters: chapters.length > 0 ? chapters : chunkIntoChapters(parsed.textContent, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: { slides: String(parsed.slides.length), imageCount: String(totalImages) },
    };
  }

  const buffer = await file.arrayBuffer();

  // 2. ZIP-based container formats (EPUB, KEPUB, iBooks, CBZ, PMLZ, DOCX, ODT, SXW, FB3, FBZ, XPS, OXPS, Pages, or nested .zip wrappers)
  const zipExtensions = [
    '.epub', '.kepub', '.ibooks', '.docx', '.docm', '.dotx', '.dotm', '.odt', '.ott', '.sxw',
    '.fb3', '.fbz', '.pages', '.cbz', '.cbg', '.xps', '.oxps', '.pmlz', '.zip',
  ];
  const bytesHead = new Uint8Array(buffer, 0, Math.min(4, buffer.byteLength));
  const looksLikeZip =
    bytesHead.length >= 4 &&
    bytesHead[0] === 0x50 && bytesHead[1] === 0x4b &&
    (bytesHead[2] === 0x03 || bytesHead[2] === 0x05 || bytesHead[2] === 0x07);

  if (zipExtensions.includes(ext) || looksLikeZip) {
    try {
      const zip = await JSZip.loadAsync(buffer);
      const entries = Object.keys(zip.files).filter((k) => !zip.files[k].dir && !isSystemZipNoise(k));

      // Check first if this ZIP wraps an inner book file (e.g., Google Drive / Dropbox / My Files zipping palmermethodbus00palm.epub!)
      if (depth < 3) {
        const hasOpfOrContainer = entries.some(
          (e) => /META-INF\/container\.xml$/i.test(e) || /\.opf$/i.test(e)
        );
        const nestedBookCandidates = entries.filter((e) =>
          /\.(epub|kepub|ibooks|mobi|azw|azw1|azw3|azw4|prc|pdb|fb2|fb3|fbz|fb2\.zip|cbz|cbt|pdf|docx|docm|dotx|odt|ott|xps|oxps|rtf|mhtml?|pml)$/i.test(e)
        );
        const nestedBookEntry = nestedBookCandidates[0];
        if (nestedBookEntry && (!hasOpfOrContainer || ext === '.zip') && ext !== '.pmlz') {
          const innerBytes = await zip.files[nestedBookEntry].async('uint8array');
          const innerCopy = new Uint8Array(innerBytes.byteLength);
          innerCopy.set(innerBytes);
          const innerBlob = new Blob([innerCopy.buffer]);
          const innerName = nestedBookEntry.split('/').pop() || nestedBookEntry;
          return await parseUniversalBookFile(innerBlob, innerName, depth + 1);
        }
      }

      // Zipped Palm Markup Language (.pmlz)
      if (ext === '.pmlz' || entries.some((e) => /\.pml$/i.test(e))) {
        const pmlEntry = entries.find((e) => /\.pml$/i.test(e));
        if (pmlEntry) {
          const createdUrls: string[] = [];
          const imageMap = new Map<string, string>();
          for (const imgPath of entries.filter((e) => isImagePath(e))) {
            const b = await zip.files[imgPath].async('uint8array');
            const mime = detectImageMimeFromBytes(b, imgPath) || 'image/png';
            const u = createObjectUrlFromBytes(b, mime, createdUrls);
            if (u) {
              imageMap.set(imgPath.toLowerCase(), u);
              imageMap.set((imgPath.split('/').pop() || imgPath).toLowerCase(), u);
            }
          }
          const rawPml = await zip.files[pmlEntry].async('string');
          const parsedPml = parsePmlMarkup(rawPml, imageMap);
          const bookBlocks: BookContentBlock[] = parsedPml.blocks.map((b) =>
            b.type === 'image' && b.imageDataUrl
              ? { type: 'image', src: b.imageDataUrl, alt: 'PML Illustration' }
              : b.type === 'heading'
              ? { type: 'heading', level: (Math.min(4, Math.max(1, b.level || 2)) as 1 | 2 | 3 | 4), text: b.text || '' }
              : { type: 'paragraph', text: b.text || '' }
          );
          const chapters = chunkBlocksIntoChapters(bookBlocks, parsedPml.title || cleanBaseTitle);
          const totalImages = countImagesInChapters(chapters);
          return {
            title: parsedPml.title || cleanBaseTitle,
            author: 'Palm Markup Book',
            format: formatLabel,
            extension: ext,
            coverUrl: bookBlocks.find((b) => b.type === 'image')?.src,
            totalImages,
            chapters,
            fullText: parsedPml.textContent,
            metadata: { imageCount: String(totalImages) },
            dispose: () => {
              for (const u of createdUrls) {
                try { URL.revokeObjectURL(u); } catch {}
              }
            },
          };
        }
      }

      // Comic Book ZIP (.cbz, .cbg) — lazy blob URLs so large manga/comics open instantaneously
      if (ext === '.cbz' || ext === '.cbg') {
        const imgEntries = entries
          .filter((name) => isImagePath(name))
          .sort((a, b) => a.localeCompare(b, undefined, { numeric: true }));
        const createdUrls: string[] = [];
        const cache = new Map<string, string>();
        const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
          if (cache.has(assetKey)) return cache.get(assetKey) || null;
          const entry = zip.files[assetKey];
          if (!entry) return null;
          const b = await entry.async('uint8array');
          const mime = detectImageMimeFromBytes(b, assetKey) || 'image/jpeg';
          const u = createObjectUrlFromBytes(b, mime, createdUrls);
          if (u) cache.set(assetKey, u);
          return u || null;
        };

        const chapters: ParsedBookChapter[] = imgEntries.map((entryName, idx) => ({
          id: `comic-${idx + 1}`,
          title: `Page ${idx + 1}`,
          content: `[Comic Page ${idx + 1}: ${entryName.split('/').pop()}]`,
          blocks: [{ type: 'image', src: '', assetKey: entryName, alt: `Page ${idx + 1}` }],
          pageNumber: idx + 1,
        }));

        if (chapters.length > 0 && chapters[0].blocks[0].type === 'image') {
          chapters[0].blocks[0].src = (await resolveAssetUrl(imgEntries[0])) || '';
        }

        return {
          title: cleanBaseTitle,
          author: 'Comic Archive',
          format: formatLabel,
          extension: ext,
          coverUrl: chapters[0]?.blocks[0]?.type === 'image' ? chapters[0].blocks[0].src : undefined,
          totalImages: chapters.length,
          chapters: chapters.length > 0 ? chapters : chunkIntoChapters('', cleanBaseTitle),
          fullText: chapters.map((c) => c.content).join('\n'),
          metadata: { pageCount: String(chapters.length), imageCount: String(chapters.length) },
          resolveAssetUrl,
          dispose: () => {
            for (const u of createdUrls) {
              try {
                URL.revokeObjectURL(u);
              } catch {}
            }
            createdUrls.length = 0;
            cache.clear();
          },
        };
      }

      // Zipped FictionBook (.fbz / .fb2.zip)
      const fb2Inside = entries.find((e) => /\.fb2$/i.test(e));
      if ((ext === '.fbz' || fb2Inside) && fb2Inside) {
        const fb2Buf = await zip.files[fb2Inside].async('arraybuffer');
        return await parseFb2Buffer(fb2Buf, cleanBaseTitle, ext, formatLabel);
      }

      // FictionBook 3.0 (.fb3)
      if (ext === '.fb3' && entries.some((e) => /body\.xml$/i.test(e))) {
        const epubLike = await parseEpubOrIbooks(zip, entries, cleanBaseTitle, ext, formatLabel);
        if (epubLike) return epubLike;
      }

      // Word OpenXML (.docx, .docm, .dotx, .dotm)
      if (['.docx', '.docm', '.dotx', '.dotm'].includes(ext) && zip.files['word/document.xml']) {
        return await parseDocxBook(zip, entries, cleanBaseTitle, ext, formatLabel);
      }

      // OpenDocument Text (.odt, .ott, .sxw)
      if (['.odt', '.ott', '.sxw'].includes(ext) && zip.files['content.xml']) {
        return await parseOdtBook(zip, entries, cleanBaseTitle, ext, formatLabel);
      }

      // OpenXPS / XPS (.xps, .oxps)
      if (['.xps', '.oxps'].includes(ext) || entries.some((e) => /\.fpage$/i.test(e))) {
        const xpsDoc = await parseXpsBook(zip, entries, cleanBaseTitle, ext, formatLabel);
        if (xpsDoc) return xpsDoc;
      }

      // Apple Pages (.pages)
      if (ext === '.pages') {
        const previewPdf = entries.find((e) => /QuickLook\/Preview\.pdf$/i.test(e));
        if (previewPdf) {
          const pdfArr = await zip.files[previewPdf].async('arraybuffer');
          return await parsePdfBook(new Blob([pdfArr], { type: 'application/pdf' }), cleanBaseTitle, ext, formatLabel);
        }
        const previewImgs = entries.filter((e) => isImagePath(e));
        if (previewImgs.length > 0) {
          const createdUrls: string[] = [];
          const blocks: BookContentBlock[] = [];
          for (const imgPath of previewImgs) {
            const b = await zip.files[imgPath].async('uint8array');
            const mime = detectImageMimeFromBytes(b, imgPath) || 'image/jpeg';
            const u = createObjectUrlFromBytes(b, mime, createdUrls);
            if (u) blocks.push({ type: 'image', src: u, alt: imgPath.split('/').pop() });
          }
          return {
            title: cleanBaseTitle,
            author: 'Apple Pages',
            format: formatLabel,
            extension: ext,
            coverUrl: blocks[0]?.type === 'image' ? blocks[0].src : undefined,
            totalImages: blocks.length,
            chapters: [{ id: 'pages-1', title: cleanBaseTitle, content: cleanBaseTitle, blocks, pageNumber: 1 }],
            fullText: cleanBaseTitle,
            metadata: { imageCount: String(blocks.length) },
            dispose: () => {
              for (const u of createdUrls) {
                try {
                  URL.revokeObjectURL(u);
                } catch {}
              }
            },
          };
        }
      }

      // EPUB / iBooks / Generic ZIP eBook (Full OPF Spine + Relative/SVG Images + Cover)
      const epubDoc = await parseEpubOrIbooks(zip, entries, cleanBaseTitle, ext, formatLabel);
      if (epubDoc) return epubDoc;

      // Fallback for plain text / markdown / html wrapped inside a .zip archive
      if (depth < 3) {
        const nestedReadable = entries.find((e) => /\.(html?|xhtml|xml|md|txt)$/i.test(e));
        if (nestedReadable) {
          const innerBytes = await zip.files[nestedReadable].async('uint8array');
          const innerCopy = new Uint8Array(innerBytes.byteLength);
          innerCopy.set(innerBytes);
          return await parseUniversalBookFile(new Blob([innerCopy.buffer]), nestedReadable.split('/').pop() || nestedReadable, depth + 1);
        }
      }
    } catch (err) {
      console.warn('ZIP book parse error, falling back:', err);
    }
  }

  // 3. Comic Book TAR (.cbt)
  if (ext === '.cbt') {
    const tarEntries = parseTarEntries(buffer)
      .filter((item) => isImagePath(item.name))
      .sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true }));
    if (tarEntries.length > 0) {
      const createdUrls: string[] = [];
      const cache = new Map<string, string>();
      const resolveAssetUrl = async (assetKey: string): Promise<string | null> => {
        if (cache.has(assetKey)) return cache.get(assetKey) || null;
        const idx = parseInt(assetKey.replace(/^tar:/, ''), 10);
        const item = tarEntries[idx];
        if (!item) return null;
        const mime = detectImageMimeFromBytes(item.bytes, item.name) || 'image/jpeg';
        const u = createObjectUrlFromBytes(item.bytes, mime, createdUrls);
        if (u) cache.set(assetKey, u);
        return u || null;
      };
      const chapters: ParsedBookChapter[] = tarEntries.map((item, idx) => ({
        id: `cbt-${idx + 1}`,
        title: `Page ${idx + 1}`,
        content: `[Comic Page ${idx + 1}: ${item.name}]`,
        blocks: [{ type: 'image', src: '', assetKey: `tar:${idx}`, alt: `Page ${idx + 1}` }],
        pageNumber: idx + 1,
      }));
      if (chapters[0].blocks[0].type === 'image') {
        chapters[0].blocks[0].src = (await resolveAssetUrl('tar:0')) || '';
      }
      return {
        title: cleanBaseTitle,
        author: 'Comic Archive (TAR)',
        format: formatLabel,
        extension: ext,
        coverUrl: chapters[0].blocks[0].type === 'image' ? chapters[0].blocks[0].src : undefined,
        totalImages: chapters.length,
        chapters,
        fullText: chapters.map((c) => c.content).join('\n'),
        metadata: { pageCount: String(chapters.length), imageCount: String(chapters.length) },
        resolveAssetUrl,
        dispose: () => {
          for (const u of createdUrls) {
            try {
              URL.revokeObjectURL(u);
            } catch {}
          }
          createdUrls.length = 0;
          cache.clear();
        },
      };
    }
  }

  // 4. FictionBook 2.0 (.fb2)
  if (ext === '.fb2') {
    return await parseFb2Buffer(buffer, cleanBaseTitle, ext, formatLabel);
  }

  // 5. Kindle / Mobipocket / PalmDB (.mobi, .prc, .azw, .azw1, .azw3, .azw4, .pdb, .kfx, .tpz)
  const kindleExts = ['.mobi', '.prc', '.azw', '.azw1', '.azw3', '.azw4', '.pdb', '.kfx', '.tpz'];
  if (kindleExts.includes(ext)) {
    try {
      const mobiDoc = await parseMobiOrKindle(buffer, cleanBaseTitle, ext, formatLabel);
      if (mobiDoc) return mobiDoc;
    } catch (err) {
      console.warn('Kindle/MOBI parse fallback:', err);
    }
  }

  // 6. RTF with Embedded Pictures
  const rawBytes = new Uint8Array(buffer);
  const textDecoder = new TextDecoder('utf-8', { fatal: false });
  const rawText = textDecoder.decode(rawBytes);

  if (ext === '.rtf') {
    return parseRtfWithImages(rawText, cleanBaseTitle, ext, formatLabel);
  }

  // 6B. Extended Structured Formats (.acsm, .pml, .lrs, .abw, .fodt, .eml, .msg, .ics, .vcs, .vcf, .vcard, .srt, .vtt, .ass, .ssa, .sub, .opml, .ps, .eps)
  const convertRichToBookBlocks = (rich: Array<{ type: string; level?: number; text?: string; rows?: string[][]; imageDataUrl?: string }>): BookContentBlock[] => {
    const out: BookContentBlock[] = [];
    for (const b of rich) {
      if (b.type === 'heading' && b.text) {
        out.push({ type: 'heading', level: (Math.min(4, Math.max(1, b.level || 2)) as 1 | 2 | 3 | 4), text: b.text });
      } else if (b.type === 'table' && b.rows) {
        out.push({ type: 'table', rows: b.rows });
      } else if (b.type === 'image' && b.imageDataUrl) {
        out.push({ type: 'image', src: b.imageDataUrl, alt: 'Embedded Image' });
      } else if (b.type === 'list-item' && b.text) {
        out.push({ type: 'list', ordered: false, items: [b.text] });
      } else if (b.text) {
        out.push({ type: 'paragraph', text: b.text });
      }
    }
    return out;
  };

  if (ext === '.acsm') {
    const parsed = parseAcsmFulfillmentXml(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: parsed.title || cleanBaseTitle,
      author: parsed.author,
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, parsed.title || cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: parsed.metadata,
    };
  }

  if (ext === '.pml') {
    const parsed = parsePmlMarkup(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: parsed.title || cleanBaseTitle,
      author: 'Palm Markup Book',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, parsed.title || cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.lrs') {
    const parsed = parseLrsBookXml(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: parsed.title || cleanBaseTitle,
      author: parsed.author,
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, parsed.title || cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.abw') {
    const parsed = parseAbiWordXml(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
    const totalImages = countImagesInChapters(chapters);
    return {
      title: cleanBaseTitle,
      author: 'AbiWord Document',
      format: formatLabel,
      extension: ext,
      coverUrl: parsed.thumbnailUrl,
      totalImages,
      chapters,
      fullText: parsed.textContent,
      metadata: { imageCount: String(totalImages) },
    };
  }

  if (ext === '.fodt') {
    const fakeZip = new JSZip();
    fakeZip.file('content.xml', rawText);
    return await parseOdtBook(fakeZip, ['content.xml'], cleanBaseTitle, ext, formatLabel);
  }

  if (ext === '.eml') {
    const parsed = parseEmlEmail(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    const chapters = chunkBlocksIntoChapters(blocks, parsed.subject || cleanBaseTitle);
    const totalImages = countImagesInChapters(chapters);
    return {
      title: parsed.subject || cleanBaseTitle,
      author: parsed.from || 'Email Message',
      format: formatLabel,
      extension: ext,
      coverUrl: parsed.images[0],
      totalImages,
      chapters,
      fullText: parsed.textContent,
      metadata: { from: parsed.from, to: parsed.to, date: parsed.date },
    };
  }

  if (ext === '.msg') {
    const parsed = parseOutlookMsgBuffer(buffer);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: cleanBaseTitle,
      author: 'Microsoft Outlook',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.ics' || ext === '.vcs') {
    const parsed = parseIcsCalendar(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: cleanBaseTitle,
      author: 'Calendar Schedule',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.vcf' || ext === '.vcard') {
    const parsed = parseVcfContacts(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
    const totalImages = countImagesInChapters(chapters);
    return {
      title: cleanBaseTitle,
      author: 'vCard Contacts',
      format: formatLabel,
      extension: ext,
      coverUrl: parsed.images[0],
      totalImages,
      chapters,
      fullText: parsed.textContent,
      metadata: { imageCount: String(totalImages) },
    };
  }

  if (['.srt', '.vtt', '.ass', '.ssa', '.sub'].includes(ext)) {
    const parsed = parseSubtitleTranscript(rawText, ext);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: cleanBaseTitle,
      author: 'Subtitle Transcript',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.opml') {
    const parsed = parseOpmlOutline(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: cleanBaseTitle,
      author: 'OPML Outline',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  if (ext === '.ps' || ext === '.eps') {
    const parsed = parsePostScriptText(rawText);
    const blocks = convertRichToBookBlocks(parsed.blocks);
    return {
      title: cleanBaseTitle,
      author: 'PostScript Document',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkBlocksIntoChapters(blocks, cleanBaseTitle),
      fullText: parsed.textContent,
      metadata: {},
    };
  }

  // 7. MHTML / MHT Web Archive with MIME Embedded Pictures
  if (ext === '.mhtml' || ext === '.mht') {
    return parseMhtmlBook(rawText, cleanBaseTitle, ext, formatLabel);
  }

  // 8. HTML / XHTML / XML / OEB / OPF
  if (['.html', '.htm', '.xhtml', '.xml', '.sgml', '.opf', '.oeb'].includes(ext)) {
    // Auto-detect FictionBook XML inside .xml extension
    if (/<FictionBook\b/i.test(rawText.slice(0, 600))) {
      return await parseFb2Buffer(buffer, cleanBaseTitle, ext, formatLabel);
    }
    const { title, blocks, plainText } = extractBlocksFromHtml(rawText, (ref) =>
      isSafeImageSrc(ref) ? { src: ref.trim() } : null
    );
    const chapters = chunkBlocksIntoChapters(blocks, title || cleanBaseTitle);
    const totalImages = countImagesInChapters(chapters);
    return {
      title: title || cleanBaseTitle,
      author: 'Markup / XML Book',
      format: formatLabel,
      extension: ext,
      totalImages,
      chapters,
      fullText: plainText,
      metadata: { imageCount: String(totalImages) },
    };
  }

  // 9. Markdown
  if (['.md', '.markdown', '.mdx'].includes(ext)) {
    return parseMarkdownBook(rawText, cleanBaseTitle, ext, formatLabel);
  }

  // 10. LaTeX
  if (['.tex', '.latex', '.bib'].includes(ext)) {
    const plain = stripLatexToText(rawText);
    return {
      title: cleanBaseTitle,
      author: 'LaTeX Manuscript',
      format: formatLabel,
      extension: ext,
      totalImages: 0,
      chapters: chunkIntoChapters(plain, cleanBaseTitle),
      fullText: plain,
      metadata: {},
    };
  }

  // 11. Other Binary eBook / Comic / Document Containers (or binary fallback guard so ZIP/binary never prints raw gibberish!)
  const binaryBookExts = [
    '.mobi', '.azw', '.azw1', '.azw3', '.azw4', '.kfx', '.tpz',
    '.prc', '.pdb', '.lit', '.lrf', '.lrx', '.tcr',
    '.rb', '.snb', '.imp', '.tr2', '.tr3', '.dnl', '.zvr', '.han', '.bkk',
    '.djvu', '.djv', '.chm', '.hlp',
    '.doc', '.dot', '.wpd', '.wps', '.cbr', '.cb7', '.cba', '.cbg', '.webarchive',
  ];

  if (binaryBookExts.includes(ext) || isLikelyBinaryBytes(rawBytes)) {
    // Note: .rb can also be plain-text Ruby or RocketBook text; only treat as binary if it contains binary bytes or RocketBook magic
    if (ext === '.rb' && !isLikelyBinaryBytes(rawBytes)) {
      const cleanedPlain = rawText.replace(/\r\n/g, '\n').trim();
      return {
        title: cleanBaseTitle,
        author: 'RocketBook / Text',
        format: formatLabel,
        extension: ext,
        totalImages: 0,
        chapters: chunkIntoChapters(cleanedPlain, cleanBaseTitle),
        fullText: cleanedPlain,
        metadata: {},
      };
    }
    if (looksLikeZip && !['.cbr', '.cb7', '.cba', '.cbg'].includes(ext)) {
      throw new Error(
        `Unable to extract readable chapters from "${fileName}". This archive may be corrupted, password-protected, or DRM-encrypted.`
      );
    }
    const createdUrls: string[] = [];
    const carved = carveEmbeddedImagesFromBinary(rawBytes, 120);
    const extracted = extractReadableStringsFromBinary(buffer);

    if (carved.length > 0 && ['.cbr', '.cb7', '.cba'].includes(ext)) {
      const chapters: ParsedBookChapter[] = carved.map((img, idx) => {
        const url = createObjectUrlFromBytes(img.bytes, img.mime, createdUrls);
        return {
          id: `bin-comic-${idx + 1}`,
          title: `Page ${idx + 1}`,
          content: `[Page ${idx + 1}]`,
          blocks: [{ type: 'image', src: url, alt: `Page ${idx + 1}` }],
          pageNumber: idx + 1,
        };
      });
      return {
        title: cleanBaseTitle,
        author: formatMeta?.category || 'Comic Archive',
        format: formatLabel,
        extension: ext,
        coverUrl: chapters[0]?.blocks[0]?.type === 'image' ? chapters[0].blocks[0].src : undefined,
        totalImages: chapters.length,
        chapters,
        fullText: chapters.map((c) => c.content).join('\n'),
        metadata: { sourceExtension: ext, imageCount: String(chapters.length) },
        dispose: () => {
          for (const u of createdUrls) {
            try {
              URL.revokeObjectURL(u);
            } catch {}
          }
        },
      };
    }

    if (carved.length > 0 || extracted.length > 80) {
      const blocks: BookContentBlock[] = [];
      if (carved.length > 0) {
        const firstUrl = createObjectUrlFromBytes(carved[0].bytes, carved[0].mime, createdUrls);
        if (firstUrl) blocks.push({ type: 'image', src: firstUrl, alt: 'Cover / Illustration 1' });
      }
      if (extracted) {
        blocks.push(...textToBlocks(extracted));
      }
      for (let i = 1; i < carved.length; i++) {
        const u = createObjectUrlFromBytes(carved[i].bytes, carved[i].mime, createdUrls);
        if (u) blocks.push({ type: 'image', src: u, alt: `Illustration ${i + 1}` });
      }

      const chapters = chunkBlocksIntoChapters(blocks, cleanBaseTitle);
      const totalImages = countImagesInChapters(chapters);

      return {
        title: cleanBaseTitle,
        author: formatMeta?.category || 'eBook',
        format: formatLabel,
        extension: ext,
        coverUrl: blocks[0]?.type === 'image' ? blocks[0].src : undefined,
        totalImages,
        chapters,
        fullText: extracted || chapters.map((c) => c.content).join('\n\n'),
        metadata: { sourceExtension: ext, imageCount: String(totalImages) },
        dispose: () => {
          for (const u of createdUrls) {
            try {
              URL.revokeObjectURL(u);
            } catch {}
          }
        },
      };
    }

    throw new Error(
      `Unable to extract readable chapters from "${fileName}". If it is DRM-protected, encrypted, or wrapped inside an unsupported archive, please open an unencrypted copy.`
    );
  }

  // 12. Plain Text & Notes
  const cleanedPlain = rawText.replace(/\r\n/g, '\n').trim();
  return {
    title: cleanBaseTitle,
    author: 'Text Document',
    format: formatLabel,
    extension: ext || '.txt',
    totalImages: 0,
    chapters: chunkIntoChapters(cleanedPlain, cleanBaseTitle),
    fullText: cleanedPlain,
    metadata: {},
  };
}

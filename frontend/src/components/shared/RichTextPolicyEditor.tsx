'use client';

import { useEffect, useRef } from 'react';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  Bold,
  Heading1,
  Heading2,
  Heading3,
  Indent,
  Italic,
  List,
  ListOrdered,
  Outdent,
  Pilcrow,
  Underline,
  Undo2,
  Redo2,
} from 'lucide-react';
import { cn } from '@/lib/utils';
import { useDemo } from '@/lib/store';

const ALLOWED_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'P',
  'DIV',
  'BLOCKQUOTE',
  'BR',
  'UL',
  'OL',
  'LI',
  'B',
  'STRONG',
  'I',
  'EM',
  'U',
]);

const ALIGNABLE_TAGS = new Set([
  'H1',
  'H2',
  'H3',
  'P',
  'DIV',
  'BLOCKQUOTE',
  'LI',
  'UL',
  'OL',
]);

const ALLOWED_ALIGNS = new Set(['left', 'center', 'right', 'justify']);

function extractSafeBlockStyle(el: Element): string {
  const parts: string[] = [];
  const styleRaw = el.getAttribute('style') || '';

  const alignMatch = styleRaw.match(/(?:^|;)\s*text-align\s*:\s*([a-z]+)/i);
  const attrAlign = (el.getAttribute('align') || '').toLowerCase();
  const alignCandidate = (alignMatch?.[1] || attrAlign).toLowerCase();
  if (ALLOWED_ALIGNS.has(alignCandidate)) {
    parts.push(`text-align: ${alignCandidate};`);
  }

  const indentMatch = styleRaw.match(/(?:^|;)\s*(margin-left|padding-left)\s*:\s*([0-9]{1,3}(?:\.[0-9]+)?)(px|rem|em)\b/i);
  if (indentMatch) {
    const num = Number(indentMatch[2]);
    const unit = indentMatch[3].toLowerCase();
    const max = unit === 'px' ? 240 : 15;
    if (Number.isFinite(num) && num > 0 && num <= max) {
      parts.push(`${indentMatch[1].toLowerCase()}: ${indentMatch[2]}${unit};`);
    }
  }

  return parts.join(' ');
}

/**
 * Client-side allowlist sanitizer mirroring backend PolicyHtmlSanitizer.
 * Strips scripts, styles, event handlers, and unsafe attributes while preserving
 * safe text alignment (left/center/right/justify) and indentation.
 */
export function sanitizePolicyHtml(raw: string): string {
  if (!raw) return '';
  if (typeof window === 'undefined' || typeof DOMParser === 'undefined') {
    return raw.replace(/<script[\s\S]*?<\/script>/gi, '').trim();
  }
  const parser = new DOMParser();
  const doc = parser.parseFromString(`<div>${raw}</div>`, 'text/html');
  const root = doc.body.firstElementChild;
  if (!root) return '';

  const walk = (node: Node): string => {
    if (node.nodeType === Node.TEXT_NODE) {
      return (node.textContent ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;');
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return '';
    const el = node as Element;
    const tag = el.tagName.toUpperCase();
    if (['SCRIPT', 'STYLE', 'IFRAME', 'OBJECT', 'EMBED', 'SVG'].includes(tag)) {
      return '';
    }
    const inner = Array.from(el.childNodes).map(walk).join('');
    if (!ALLOWED_TAGS.has(tag)) {
      return inner;
    }
    const lower = tag.toLowerCase();
    if (lower === 'br') return '<br/>';
    if (ALIGNABLE_TAGS.has(tag)) {
      const safeStyle = extractSafeBlockStyle(el);
      if (safeStyle) {
        return `<${lower} style="${safeStyle}">${inner}</${lower}>`;
      }
    }
    return `<${lower}>${inner}</${lower}>`;
  };

  return Array.from(root.childNodes).map(walk).join('').trim();
}

export function isPolicyHtmlEmpty(html: string): boolean {
  const text = sanitizePolicyHtml(html)
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .trim();
  return text.length === 0;
}

interface RichTextPolicyEditorProps {
  value: string;
  onChange: (html: string) => void;
  placeholder?: string;
  isLight?: boolean;
}

export function RichTextPolicyEditor({
  value,
  onChange,
  placeholder = 'Write headings, bullet points, nested sub-points, or plain notes...',
  isLight: isLightProp,
}: RichTextPolicyEditorProps) {
  const { state } = useDemo();
  const isLight = isLightProp !== undefined ? isLightProp : state.theme === 'light';
  const editorRef = useRef<HTMLDivElement>(null);
  const lastHtmlRef = useRef<string>(value);

  useEffect(() => {
    if (!editorRef.current) return;
    if (value !== lastHtmlRef.current) {
      editorRef.current.innerHTML = sanitizePolicyHtml(value);
      lastHtmlRef.current = value;
    }
  }, [value]);

  useEffect(() => {
    if (editorRef.current && value && !editorRef.current.innerHTML) {
      editorRef.current.innerHTML = sanitizePolicyHtml(value);
      lastHtmlRef.current = value;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const emitChange = () => {
    if (!editorRef.current) return;
    const sanitized = sanitizePolicyHtml(editorRef.current.innerHTML);
    lastHtmlRef.current = sanitized;
    onChange(sanitized);
  };

  const exec = (command: string, val?: string) => {
    editorRef.current?.focus();
    try {
      document.execCommand('styleWithCSS', false, 'false');
      document.execCommand(command, false, val);
    } catch {
      // Ignore unsupported command errors in rare browsers
    }
    emitChange();
  };

  const toolbarBtnCls = cn(
    'inline-flex items-center justify-center h-7 w-7 rounded-lg border text-xs transition cursor-pointer shrink-0',
    isLight
      ? 'border-slate-200 bg-[#ffffff] text-slate-700 hover:bg-amber-50 hover:border-amber-300 hover:text-slate-900'
      : 'border-white/10 bg-white/[0.04] text-mist-200 hover:bg-amber-400/15 hover:border-amber-400/40 hover:text-[#ffffff]',
  );

  return (
    <div
      className={cn(
        'rounded-2xl border overflow-hidden transition',
        isLight ? 'border-slate-300 bg-[#ffffff]' : 'border-white/15 bg-black/30',
      )}
    >
      {/* Minimal Notion-style Formatting Toolbar */}
      <div
        className={cn(
          'flex items-center gap-1 flex-wrap px-2.5 py-2 border-b',
          isLight ? 'border-slate-200 bg-slate-50' : 'border-white/10 bg-white/[0.03]',
        )}
      >
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('undo')} className={toolbarBtnCls} title="Undo" aria-label="Undo">
          <Undo2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => e.preventDefault()} onClick={() => exec('redo')} className={toolbarBtnCls} title="Redo" aria-label="Redo">
          <Redo2 className="h-3.5 w-3.5" />
        </button>
        <span className={cn('mx-1 h-4 w-px', isLight ? 'bg-slate-300' : 'bg-white/15')} />
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('formatBlock', '<h1>'); }} className={toolbarBtnCls} title="Heading 1">
          <Heading1 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('formatBlock', '<h2>'); }} className={toolbarBtnCls} title="Heading 2">
          <Heading2 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('formatBlock', '<h3>'); }} className={toolbarBtnCls} title="Sub-heading (H3)">
          <Heading3 className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('formatBlock', '<p>'); }} className={toolbarBtnCls} title="Normal paragraph">
          <Pilcrow className="h-3.5 w-3.5" />
        </button>

        <span className={cn('mx-1 h-4 w-px', isLight ? 'bg-slate-300' : 'bg-white/15')} />

        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('bold'); }} className={toolbarBtnCls} title="Bold">
          <Bold className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('italic'); }} className={toolbarBtnCls} title="Italic">
          <Italic className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('underline'); }} className={toolbarBtnCls} title="Underline">
          <Underline className="h-3.5 w-3.5" />
        </button>

        <span className={cn('mx-1 h-4 w-px', isLight ? 'bg-slate-300' : 'bg-white/15')} />

        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('insertUnorderedList'); }} className={toolbarBtnCls} title="Bullet list">
          <List className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('insertOrderedList'); }} className={toolbarBtnCls} title="Numbered list">
          <ListOrdered className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('indent'); }} className={toolbarBtnCls} title="Indent (Sub-point)">
          <Indent className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('outdent'); }} className={toolbarBtnCls} title="Outdent">
          <Outdent className="h-3.5 w-3.5" />
        </button>

        <span className={cn('mx-1 h-4 w-px', isLight ? 'bg-slate-300' : 'bg-white/15')} />

        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('justifyLeft'); }} className={toolbarBtnCls} title="Align left" aria-label="Align left">
          <AlignLeft className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('justifyCenter'); }} className={toolbarBtnCls} title="Align center" aria-label="Align center">
          <AlignCenter className="h-3.5 w-3.5" />
        </button>
        <button type="button" onMouseDown={(e) => { e.preventDefault(); exec('justifyRight'); }} className={toolbarBtnCls} title="Align right" aria-label="Align right">
          <AlignRight className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Editable Rich-Text Canvas */}
      <div className="relative">
        {isPolicyHtmlEmpty(value) && (
          <div
            className={cn(
              'pointer-events-none absolute left-4 top-3 text-xs select-none',
              isLight ? 'text-slate-400' : 'text-mist-500',
            )}
          >
            {placeholder}
          </div>
        )}
        <div
          ref={editorRef}
          contentEditable
          suppressContentEditableWarning
          onInput={emitChange}
          onBlur={emitChange}
          onKeyDown={(e) => {
            if (e.key === 'Tab') {
              e.preventDefault();
              exec(e.shiftKey ? 'outdent' : 'indent');
            }
          }}
          className={cn(
            'policy-rich-content min-h-[200px] max-h-[420px] overflow-y-auto px-4 py-3 outline-none',
            isLight ? 'is-light bg-[#ffffff] text-[#0f172a]' : 'is-dark bg-transparent',
          )}
        />
      </div>
    </div>
  );
}

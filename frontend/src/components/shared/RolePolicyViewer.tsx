'use client';

import { ShieldCheck, X } from 'lucide-react';
import { sanitizePolicyHtml } from '@/components/shared/RichTextPolicyEditor';
import type { RolePolicyDto } from '@/lib/rolePoliciesApi';
import { cn } from '@/lib/utils';

export function PolicyHtmlRenderer({
  html,
  isLight = false,
}: {
  html: string;
  isLight?: boolean;
}) {
  const safeHtml = sanitizePolicyHtml(html);
  return (
    <div
      className={cn(
        'text-sm leading-relaxed',
        isLight ? 'text-slate-700' : 'text-slate-200',
        '[&_h1]:text-xl [&_h1]:font-bold [&_h1]:mt-3 [&_h1]:mb-1.5',
        isLight ? '[&_h1]:text-slate-900 [&_h2]:text-slate-900 [&_h3]:text-slate-800' : '[&_h1]:text-[#ffffff] [&_h2]:text-[#ffffff] [&_h3]:text-amber-200',
        '[&_h2]:text-base [&_h2]:font-bold [&_h2]:mt-2.5 [&_h2]:mb-1',
        '[&_h3]:text-sm [&_h3]:font-semibold [&_h3]:mt-2 [&_h3]:mb-1',
        '[&_p]:my-1',
        '[&_ul]:list-disc [&_ul]:pl-5 [&_ul]:my-1.5 [&_ul_ul]:list-[circle] [&_ul_ul]:pl-5 [&_ul_ul_ul]:list-[square]',
        '[&_ol]:list-decimal [&_ol]:pl-5 [&_ol]:my-1.5 [&_ol_ol]:list-[lower-alpha] [&_ol_ol]:pl-5',
        '[&_li]:my-0.5',
        '[&_strong]:font-bold [&_b]:font-bold',
      )}
      dangerouslySetInnerHTML={{ __html: safeHtml }}
    />
  );
}

export function RolePoliciesViewerModal({
  isOpen,
  onClose,
  policies,
  roleLabel,
  isLight = false,
}: {
  isOpen: boolean;
  onClose: () => void;
  policies: RolePolicyDto[];
  roleLabel: string;
  isLight?: boolean;
}) {
  if (!isOpen) return null;

  return (
    <div onClick={e => { if (e.target === e.currentTarget) onClose(); }} className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-md animate-in fade-in duration-150">
      <div
        className={cn(
          'relative w-full max-w-2xl max-h-[85vh] flex flex-col rounded-3xl border shadow-2xl overflow-hidden',
          isLight
            ? 'border-slate-200 bg-[#ffffff] text-slate-900'
            : 'border-white/15 bg-ink-900 text-[#ffffff]',
        )}
      >
        <div
          className={cn(
            'flex items-center justify-between px-5 py-4 border-b shrink-0',
            isLight ? 'border-slate-200 bg-amber-50/60' : 'border-white/10 bg-white/[0.02]',
          )}
        >
          <div className="flex items-center gap-3 min-w-0">
            <div
              className={cn(
                'grid h-9 w-9 place-items-center rounded-xl border shrink-0',
                isLight
                  ? 'border-amber-300 bg-amber-100 text-amber-700'
                  : 'border-amber-400/40 bg-amber-400/15 text-amber-300',
              )}
            >
              <ShieldCheck className="h-4.5 w-4.5" />
            </div>
            <div className="min-w-0">
              <h2 className="font-display text-base font-bold truncate">
                Service Policies &amp; Authority
              </h2>
              <p className={cn('text-[11px] truncate', isLight ? 'text-slate-500' : 'text-mist-400')}>
                {roleLabel} · {policies.length} active {policies.length === 1 ? 'policy' : 'policies'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className={cn(
              'grid h-8 w-8 place-items-center rounded-xl border transition cursor-pointer shrink-0',
              isLight
                ? 'border-slate-200 text-slate-500 hover:bg-slate-100 hover:text-slate-900'
                : 'border-white/10 text-mist-400 hover:bg-white/10 hover:text-[#ffffff]',
            )}
            aria-label="Close policies"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto px-5 py-4 space-y-4">
          {policies.map((policy) => (
            <article
              key={policy.id}
              className={cn(
                'rounded-2xl border p-4 space-y-2',
                isLight ? 'border-slate-200 bg-slate-50/70' : 'border-white/10 bg-white/[0.03]',
              )}
            >
              <div className="flex items-start justify-between gap-2 pb-2 border-b border-white/10">
                <div className="min-w-0">
                  <h3 className={cn('text-sm font-bold', isLight ? 'text-slate-900' : 'text-white')}>
                    {policy.title}
                  </h3>
                  <p className={cn('text-[10px] mt-0.5', isLight ? 'text-slate-500' : 'text-mist-400')}>
                    {policy.departmentName ? `${policy.departmentName} · ` : ''}
                    {policy.hotelName ? policy.hotelName : 'Global Policy'}
                    {policy.createdByName ? ` · Published by ${policy.createdByName}` : ''}
                  </p>
                </div>
              </div>
              <PolicyHtmlRenderer html={policy.contentHtml} isLight={isLight} />
            </article>
          ))}
        </div>
      </div>
    </div>
  );
}

import type { ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import { cn } from '@/lib/utils';

interface PanelProps {
  title?: string;
  hint?: string;
  icon?: LucideIcon;
  action?: ReactNode;
  className?: string;
  bodyClassName?: string;
  /** Keep the header (and `subHeader`) pinned to the top of the scroll area while the body scrolls. */
  sticky?: boolean;
  stickyClassName?: string;
  /** Extra row shown under the header (e.g. filter chips). Pinned together with the header when `sticky`. */
  subHeader?: ReactNode;
  /** Replaces the title/icon block on the left of the header (e.g. filter chips). */
  headerLeft?: ReactNode;
  children: ReactNode;
}

export function Panel({ title, hint, icon: Icon, action, className, bodyClassName, sticky = false, stickyClassName, subHeader, headerLeft, children }: PanelProps) {
  const header =
    title || action || headerLeft ? (
      <header className="flex flex-col sm:flex-row sm:items-center items-start justify-between gap-3 border-b border-white/[0.06] px-4 sm:px-5 py-3.5 sm:py-4">
        {headerLeft ? (
          <div className="min-w-0 w-full sm:w-auto">{headerLeft}</div>
        ) : (
        <div className="flex items-center gap-3">
          {Icon && (
            <span className="accent-soft grid h-9 w-9 place-items-center rounded-xl shrink-0">
              <Icon className="h-4 w-4" aria-hidden />
            </span>
          )}
          <div>
            <h2 className="text-sm font-semibold text-white">{title}</h2>
            {hint && <p className="mt-0.5 text-xs text-mist-400 hidden sm:block">{hint}</p>}
          </div>
        </div>
        )}
        {action && <div className="w-full sm:w-auto shrink-0">{action}</div>}
      </header>
    ) : null;

  const subHeaderRow = subHeader ? (
    <div className="border-b border-white/[0.06] px-3.5 sm:px-5 py-2.5">{subHeader}</div>
  ) : null;

  return (
    <section className={cn('panel', className)}>
      {sticky ? (
        <div className={cn("sticky top-0 z-30 rounded-t-2xl bg-ink-850/95 backdrop-blur-md", stickyClassName)}>
          {header}
          {subHeaderRow}
        </div>
      ) : (
        <>
          {header}
          {subHeaderRow}
        </>
      )}
      <div className={cn('p-3.5 sm:p-5', bodyClassName)}>{children}</div>
    </section>
  );
}

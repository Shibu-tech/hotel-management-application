'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck } from 'lucide-react';
import { useAuth } from '@/lib/authContext';
import { useDemo } from '@/lib/store';
import { fetchMyPolicies, type RolePolicyDto } from '@/lib/rolePoliciesApi';
import { subscribeHotelFrontDeskStream } from '@/lib/frontDeskRequestsApi';
import { PolicyHtmlRenderer } from '@/components/shared/RolePolicyViewer';
import { cn } from '@/lib/utils';

export function FulfillerPoliciesTab() {
  const { user } = useAuth();
  const { state, currentHotelSlug } = useDemo();
  const isLight = state.theme === 'light';

  const [policies, setPolicies] = useState<RolePolicyDto[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    let active = true;
    const load = () => {
      fetchMyPolicies()
        .then((rows) => {
          if (active) setPolicies(Array.isArray(rows) ? rows : []);
        })
        .catch(() => {
          if (active) setPolicies([]);
        })
        .finally(() => {
          if (active) setLoading(false);
        });
    };
    load();

    const slug = user?.hotelSlug || currentHotelSlug;
    let unsubscribe: (() => void) | undefined;
    if (slug) {
      unsubscribe = subscribeHotelFrontDeskStream(slug, () => {
        load();
      });
    }
    return () => {
      active = false;
      unsubscribe?.();
    };
  }, [user?.hotelSlug, currentHotelSlug]);

  return (
    <div className="flex flex-col gap-3.5 pb-6 sm:pb-8 text-xs">
      <div
        className={cn(
          'rounded-3xl border p-4 sm:p-5 transition-colors',
          isLight
            ? 'border-[#e7e2d7] bg-[#ffffff] shadow-[0_4px_18px_rgba(53,50,41,0.04)]'
            : 'border-amber-500/30 bg-amber-500/[0.06] text-white',
        )}
      >
        <div className="flex items-center gap-3">
          <div
            className={cn(
              'grid h-9 w-9 shrink-0 place-items-center rounded-xl border',
              isLight
                ? 'border-[#e7e2d7] bg-[#f6f3ec] text-[#353229]'
                : 'border-amber-400/30 bg-amber-500/20 text-amber-300',
            )}
          >
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className={cn('font-bold text-sm sm:text-base', isLight ? 'text-[#353229]' : 'text-white')}>
              Service Policies &amp; Authority
            </h2>
            <p className={cn('text-[11px] mt-0.5', isLight ? 'text-[#686252]' : 'text-mist-300')}>
              {policies.length} active {policies.length === 1 ? 'policy' : 'policies'} published by your General Manager
            </p>
          </div>
        </div>
      </div>

      {loading ? (
        <div className={cn('rounded-2xl border p-8 text-center text-xs', isLight ? 'border-[#e7e2d7] bg-white text-[#686252]' : 'border-white/10 bg-ink-900 text-mist-400')}>
          Loading policies...
        </div>
      ) : policies.length === 0 ? (
        <div className={cn('rounded-2xl border border-dashed p-8 text-center', isLight ? 'border-[#d7d0c1] bg-white text-[#686252]' : 'border-white/15 bg-white/[0.02] text-mist-400')}>
          No policies have been published for your role yet.
        </div>
      ) : (
        <div className="space-y-3">
          {policies.map((policy) => (
            <article
              key={policy.id}
              className={cn(
                'rounded-2xl border p-4 space-y-2',
                isLight ? 'border-[#e7e2d7] bg-white' : 'border-white/10 bg-ink-900/80',
              )}
            >
              <div className="pb-2 border-b border-white/10">
                <h3 className={cn('text-sm font-bold', isLight ? 'text-[#353229]' : 'text-white')}>
                  {policy.title}
                </h3>
                <p className={cn('text-[10px] mt-0.5', isLight ? 'text-[#686252]' : 'text-mist-400')}>
                  {policy.departmentName ? `${policy.departmentName} · ` : ''}
                  {policy.hotelName || ''}
                  {policy.createdByName ? ` · Published by ${policy.createdByName}` : ''}
                </p>
              </div>
              <PolicyHtmlRenderer html={policy.contentHtml} isLight={isLight} />
            </article>
          ))}
        </div>
      )}
    </div>
  );
}

import type { Metadata } from 'next';
import { notFound } from 'next/navigation';
import { RoleDashboard } from '@/components/staff/RoleDashboard';
import { GuestPortalPreview } from '@/components/shared/GuestPortalPreview';
import { roleBySlug } from '@/lib/roles';

// Guest QR links provide room and token values at request time.
export const dynamic = 'force-dynamic';

export async function generateMetadata({
  params,
}: {
  params: Promise<{ slug: string; role: string }>;
}): Promise<Metadata> {
  const { slug, role } = await params;
  if (role === 'guest') {
    return { title: `Guest Portal · ${slug.toUpperCase()} · Helloreception` };
  }
  const meta = roleBySlug(role);
  return {
    title: meta
      ? `${meta.name} · ${slug.toUpperCase()} · Helloreception`
      : 'Helloreception Hotel Portal',
  };
}

export default async function HotelRolePage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string; role: string }>;
  searchParams?: Promise<{ room?: string; token?: string; dept?: string }>;
}) {
  const { slug, role } = await params;

  if (role === 'guest') {
    const sParams = (await searchParams) ?? {};
    const room = sParams.room || '';
    const token = sParams.token || '';
    return <GuestPortalPreview room={room} token={token} hotelSlug={slug} />;
  }

  const meta = roleBySlug(role);
  if (!meta) {
    notFound();
  }

  return <RoleDashboard roleId={meta.id} hotelSlug={slug} />;
}

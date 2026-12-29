import type { Metadata } from 'next';
import { HotelPreview } from '@/components/shared/HotelPreview';

export const metadata: Metadata = {
  title: 'Helloreception · Hotel Operations Platform',
  description: 'Experience seamless hospitality management, connected staff portals, and guest services with Helloreception.',
};

export default function RootPage() {
  return <HotelPreview />;
}

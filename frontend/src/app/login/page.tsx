import type { Metadata } from 'next';
import { PortalLoginView } from '@/components/login/PortalLoginView';

export const metadata: Metadata = {
  title: 'Helloreception — Portal Login',
  description: 'Hotel operations and staff portal login for Helloreception.',
};

export default function LoginPage() {
  return <PortalLoginView />;
}

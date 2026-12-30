import type { Metadata, Viewport } from 'next';
import type { ReactNode } from 'react';
import { DemoProvider } from '@/lib/store';
import { AuthProvider } from '@/lib/authContext';
import { I18nProvider } from '@/lib/i18n';
import { GoogleTranslate } from '@/components/shared/GoogleTranslate';
import { DesktopUpdateBanner } from '@/components/shared/DesktopUpdateBanner';
import './globals.css';

export const metadata: Metadata = {
  title: 'Helloreception',
  description: 'Multi-tenant hotel operations platform with staff portals, guest portal, and admin control.',
  icons: { icon: '/icon.svg' },
};

export const viewport: Viewport = {
  themeColor: '#f8fafc',
  colorScheme: 'light',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" data-theme="light" className="light" suppressHydrationWarning>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="anonymous" />
        <link
          href="https://fonts.googleapis.com/css2?family=Cormorant+Garamond:ital,wght@0,400;0,600;0,700;1,400&family=Playfair+Display:ital,wght@0,400;0,600;0,700;1,400&family=Manrope:wght@300;400;500;600;700;800&family=Inter:wght@300;400;500;600;700&display=swap"
          rel="stylesheet"
        />
        <script
          dangerouslySetInnerHTML={{
            __html: `(function(){try{var theme='light';var s=localStorage.getItem('grand-azure-demo-v1');if(s){var d=JSON.parse(s);if(d&&d.theme==='dark'){theme='dark';}}document.documentElement.dataset.theme=theme;document.documentElement.classList.remove('light','dark');document.documentElement.classList.add(theme);}catch(e){document.documentElement.dataset.theme='light';document.documentElement.classList.add('light');}try{var gt=localStorage.getItem('grand_adp_guest_theme_option');if(gt){document.documentElement.dataset.guestTheme=gt;}}catch(e){}})();`,
          }}
        />
      </head>
      <body>
        <I18nProvider>
          <AuthProvider>
            <DemoProvider>
              {children}
              <DesktopUpdateBanner />
              <GoogleTranslate />
            </DemoProvider>
          </AuthProvider>
        </I18nProvider>
      </body>
    </html>
  );
}

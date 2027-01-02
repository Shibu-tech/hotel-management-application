import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.grandadp.fulfiller',
  appName: 'Grand ADP Fulfiller',
  webDir: 'mobile-www',
  server: {
    url: 'https://15-207-98-253.sslip.io/login',
    cleartext: false,
    allowNavigation: [
      '15-207-98-253.sslip.io',
      '65-2-127-167.sslip.io',
      '*.sslip.io',
      'hotel-management-application-seven.vercel.app',
      '*.vercel.app',
      'hotel-management-application-4v49.onrender.com',
    ],
  },
  plugins: {
    PushNotifications: {
      presentationOptions: ['badge', 'sound', 'alert'],
    },
  },
};

export default config;
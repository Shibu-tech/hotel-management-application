import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.grandadp.fulfiller',
  appName: 'Grand ADP Fulfiller',
  webDir: 'mobile-www',
  server: {
    url: 'https://hotel-management-application-seven.vercel.app/login',
    cleartext: false,
    allowNavigation: [
      'hotel-management-application-seven.vercel.app',
      '*.vercel.app',
      '65-2-127-167.sslip.io',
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
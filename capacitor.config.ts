import type { CapacitorConfig } from '@capacitor/cli';

const serverUrl = process.env.CAPACITOR_SERVER_URL || 'https://nexus-life-os-2en.pages.dev';

const config: CapacitorConfig = {
  appId: 'com.nexus.lifeos',
  appName: 'Nexus OS',
  webDir: 'mobile-shell',
  server: {
    url: serverUrl,
    cleartext: serverUrl.startsWith('http://'),
    androidScheme: 'https',
  },
  android: {
    allowMixedContent: false,
    backgroundColor: '#000000',
  },
};

export default config;

import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'id.my.archiella.duitbot',
  appName: 'MeoWallet',
  webDir: 'dist/web',
  backgroundColor: '#FFF5DD',
  server: {
    url: 'https://duit.archiella.my.id',
    cleartext: false,
    androidScheme: 'https',
  },
  android: {
    backgroundColor: '#FFF5DD',
    allowMixedContent: false,
    captureInput: true,
    webContentsDebuggingEnabled: false,
  },
};

export default config;

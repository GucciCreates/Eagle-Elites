/// <reference types="@capacitor/push-notifications" />
import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  // Can never change once the app is in a store.
  appId: 'com.eagleselitepk.app',
  appName: 'Eagles Elite',
  webDir: 'www',
  backgroundColor: '#fbfaf6',
  plugins: {
    // The eagle, still. src/opening.ts hides it once the first page is drawn and carries on from the same picture;
    // 10 seconds is the longest it can stay. The first start after installing can take more than 4 on an iPhone,
    // and an empty page would show in between.
    SplashScreen: { launchShowDuration: 10000, backgroundColor: '#dff1fb' },
    // Also shows an alert that arrives while the app is open.
    PushNotifications: { presentationOptions: ['banner', 'list', 'sound'] },
    // Dark clock and battery on the app's light pages. The hint says what index.html asks for, so the first
    // page doesn't start under the clock and then jump.
    SystemBars: { style: 'LIGHT', initialViewportFitValueHint: 'cover' },
  },
};

export default config;

import { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: "com.leonel.appmobile",
  appName: "AppMobile",
  webDir: "www",
server: {
  cleartext: true,
  androidScheme: 'http'
}
};

export default config;
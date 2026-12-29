// Adds the values that belong to whoever ships the app to app.json. See docs/configuration.md.
const {
  CALLMATE_APP_ID = 'com.marseltechlabs.callmate',
  EXPO_OWNER,
  EAS_PROJECT_ID,
  EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID,
  EXPO_PUBLIC_API_URL,
  EAS_BUILD,
  EAS_BUILD_PROFILE,
} = process.env;

module.exports = ({ config }) => {
  if (EAS_BUILD && EAS_BUILD_PROFILE !== 'development' && !EXPO_PUBLIC_API_URL) {
    throw new Error('Set EXPO_PUBLIC_API_URL for this EAS environment, or the app would look for its API on localhost.');
  }
  // 123-abc.apps.googleusercontent.com -> com.googleusercontent.apps.123-abc
  const iosUrlScheme = EXPO_PUBLIC_GOOGLE_IOS_CLIENT_ID?.split('.').reverse().join('.');

  return {
    ...config,
    scheme: [...config.scheme, CALLMATE_APP_ID],
    ios: { ...config.ios, bundleIdentifier: CALLMATE_APP_ID },
    android: { ...config.android, package: CALLMATE_APP_ID },
    plugins: [
      ...config.plugins,
      ...(iosUrlScheme ? [['@react-native-google-signin/google-signin', { iosUrlScheme }]] : []),
    ],
    ...(EXPO_OWNER ? { owner: EXPO_OWNER } : {}),
    ...(EAS_PROJECT_ID
      ? {
          updates: { url: `https://u.expo.dev/${EAS_PROJECT_ID}`, checkAutomatically: 'ON_LOAD', fallbackToCacheTimeout: 0 },
          extra: { ...config.extra, eas: { projectId: EAS_PROJECT_ID } },
        }
      : {}),
  };
};

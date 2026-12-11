const FIREBASE_SDK_VERSION = "13.4.0";
const FIREBASE_APP_NAME = "nk-gupta-phone-verification";
export const PHONE_RESEND_COOLDOWN_SECONDS = 60;
export const firebasePhoneAuthTestMode = import.meta.env.DEV
  && import.meta.env.VITE_FIREBASE_PHONE_AUTH_TESTING === "true";
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebasePhoneAuthConfigured = Object.values(firebaseConfig)
  .every((value) => typeof value === "string" && value.trim());

export function normalizePhoneNumber(value) {
  const compact = String(value || "").replace(/[\s()-]/g, "");
  if (/^9\d{9}$/.test(compact)) return `+977${compact}`;
  if (/^977\d{10}$/.test(compact)) return `+${compact}`;
  return /^\+[1-9]\d{7,14}$/.test(compact) ? compact : null;
}

export async function loadFirebasePhoneAuth() {
  if (!firebasePhoneAuthConfigured) {
    throw new Error("Phone sign-in is currently unavailable. Please try again later.");
  }
  const cdn = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appSdk, authSdk] = await Promise.all([
    import(/* @vite-ignore */ `${cdn}/firebase-app.js`),
    import(/* @vite-ignore */ `${cdn}/firebase-auth.js`),
  ]);
  const app = appSdk.getApps().find((item) => item.name === FIREBASE_APP_NAME)
    || appSdk.initializeApp(firebaseConfig, FIREBASE_APP_NAME);
  const auth = authSdk.getAuth(app);
  if (firebasePhoneAuthTestMode) auth.settings.appVerificationDisabledForTesting = true;
  return {
    auth,
    RecaptchaVerifier: authSdk.RecaptchaVerifier,
    signInWithPhoneNumber: authSdk.signInWithPhoneNumber,
    signOut: authSdk.signOut,
  };
}

export function firebasePhoneErrorMessage(error) {
  const messages = {
    "auth/invalid-phone-number": "Enter a valid phone number, such as 9800000000 or +977 9800000000.",
    "auth/too-many-requests": "Too many code requests. Wait a while before trying again.",
    "auth/quota-exceeded": "SMS verification is temporarily unavailable. Try again later.",
    "auth/billing-not-enabled": "SMS verification is temporarily unavailable. Try again later.",
    "auth/captcha-check-failed": "The security check couldn't be completed. Please try again.",
    "auth/invalid-app-credential": "The security check couldn't be completed. Refresh the page and try again.",
    "auth/missing-app-credential": "The security check couldn't be completed. Refresh the page and try again.",
    "auth/operation-not-allowed": "Phone sign-in is currently unavailable. Try another sign-in method.",
    "auth/unauthorized-domain": "Phone sign-in is unavailable on this website. Please contact support.",
    "auth/app-not-authorized": "Phone sign-in is currently unavailable. Try another sign-in method.",
    "auth/invalid-api-key": "Phone verification is temporarily unavailable. Please try again later.",
    "auth/project-not-found": "Phone verification is temporarily unavailable. Please try again later.",
    "auth/network-request-failed": "Could not connect. Check your internet connection and try again.",
    "auth/invalid-verification-code": "That code is incorrect. Check the code and try again.",
    "auth/code-expired": "That code has expired. Request a new verification code.",
    "auth/session-expired": "This verification session has expired. Request a new code.",
  };
  if (messages[error?.code]) return messages[error.code];
  return "Phone verification couldn't be completed. Please try again.";
}

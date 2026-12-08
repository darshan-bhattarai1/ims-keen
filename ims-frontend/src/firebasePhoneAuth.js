const FIREBASE_SDK_VERSION = "13.4.0";
const FIREBASE_APP_NAME = "nk-gupta-phone-verification";
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

export const firebasePhoneAuthConfigured = Object.values(firebaseConfig)
  .every((value) => typeof value === "string" && value.trim());

export async function loadFirebasePhoneAuth() {
  if (!firebasePhoneAuthConfigured) {
    throw new Error("Firebase phone verification is not configured. Add the Firebase web app settings to the frontend environment.");
  }
  const cdn = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appSdk, authSdk] = await Promise.all([
    import(/* @vite-ignore */ `${cdn}/firebase-app.js`),
    import(/* @vite-ignore */ `${cdn}/firebase-auth.js`),
  ]);
  const app = appSdk.getApps().find((item) => item.name === FIREBASE_APP_NAME)
    || appSdk.initializeApp(firebaseConfig, FIREBASE_APP_NAME);
  const auth = authSdk.getAuth(app);
  return {
    auth,
    RecaptchaVerifier: authSdk.RecaptchaVerifier,
    signInWithPhoneNumber: authSdk.signInWithPhoneNumber,
    signOut: authSdk.signOut,
  };
}

export function firebasePhoneErrorMessage(error) {
  const messages = {
    "auth/invalid-phone-number": "Enter a valid phone number in international format, such as +977 98XXXXXXXX.",
    "auth/too-many-requests": "Too many code requests. Wait a while before trying again.",
    "auth/quota-exceeded": "SMS verification is temporarily unavailable. Try again later.",
    "auth/billing-not-enabled": "Enable billing for this Firebase project to send SMS verification codes.",
    "auth/captcha-check-failed": "The verification check failed. Please try again.",
    "auth/invalid-app-credential": "Firebase rejected the reCAPTCHA check. Confirm this site's domain is authorized, reload the page, and try again.",
    "auth/missing-app-credential": "Firebase did not receive a reCAPTCHA check. Reload the page and try again.",
    "auth/operation-not-allowed": "Phone sign-in is not enabled for this Firebase project.",
    "auth/unauthorized-domain": "This website domain is not authorized in Firebase Authentication.",
    "auth/app-not-authorized": "This website is not authorized to use this Firebase API key. Check the API key restrictions and authorized domains.",
    "auth/invalid-api-key": "The Firebase API key is invalid. Check VITE_FIREBASE_API_KEY in the frontend environment.",
    "auth/project-not-found": "Firebase could not find this project. Check the Firebase project ID and web app configuration.",
    "auth/network-request-failed": "Firebase could not connect. Check your internet connection and try again.",
    "auth/invalid-verification-code": "That code is incorrect. Check the SMS and enter the six-digit code again.",
    "auth/code-expired": "That code has expired. Request a new verification code.",
    "auth/session-expired": "This verification session has expired. Request a new code.",
  };
  if (messages[error?.code]) return messages[error.code];
  if (error?.code) return `Firebase returned ${error.code}. Check the Firebase Authentication settings and try again.`;
  const detail = typeof error?.message === "string"
    ? error.message.replace(/https?:\/\/\S+/g, "a Firebase service URL").slice(0, 180)
    : "";
  return detail
    ? `Phone verification failed to start: ${detail}`
    : "Phone verification failed without a Firebase error code. Reload the page and check the Firebase phone-auth settings.";
}

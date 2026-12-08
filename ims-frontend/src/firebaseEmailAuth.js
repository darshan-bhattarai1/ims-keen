const FIREBASE_SDK_VERSION = "13.4.0";
const FIREBASE_APP_NAME = "nk-gupta-email-verification";
const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID,
  appId: import.meta.env.VITE_FIREBASE_APP_ID,
};

async function loadFirebaseEmailAuth() {
  if (!Object.values(firebaseConfig).every((value) => typeof value === "string" && value.trim())) {
    throw new Error("Firebase email verification is not configured. Add the Firebase web app settings to the frontend environment.");
  }
  const cdn = `https://www.gstatic.com/firebasejs/${FIREBASE_SDK_VERSION}`;
  const [appSdk, authSdk] = await Promise.all([
    import(/* @vite-ignore */ `${cdn}/firebase-app.js`),
    import(/* @vite-ignore */ `${cdn}/firebase-auth.js`),
  ]);
  const app = appSdk.getApps().find((item) => item.name === FIREBASE_APP_NAME)
    || appSdk.initializeApp(firebaseConfig, FIREBASE_APP_NAME);
  return { auth: authSdk.getAuth(app), authSdk };
}

export async function signInOrCreateFirebaseEmailUser(email, password) {
  const { auth, authSdk } = await loadFirebaseEmailAuth();
  try {
    const result = await authSdk.signInWithEmailAndPassword(auth, email, password);
    return { user: result.user, created: false };
  } catch (signInError) {
    if (!["auth/user-not-found", "auth/invalid-credential", "auth/invalid-login-credentials"].includes(signInError?.code)) {
      throw signInError;
    }
    try {
      const result = await authSdk.createUserWithEmailAndPassword(auth, email, password);
      return { user: result.user, created: true };
    } catch (createError) {
      if (createError?.code === "auth/email-already-in-use") throw signInError;
      throw createError;
    }
  }
}

export async function signInFirebaseEmailUser(email, password) {
  const { auth, authSdk } = await loadFirebaseEmailAuth();
  const result = await authSdk.signInWithEmailAndPassword(auth, email, password);
  return result.user;
}

export async function sendFirebasePasswordResetEmail(email, continuePath = "/login?passwordReset=1") {
  const { auth, authSdk } = await loadFirebaseEmailAuth();
  await authSdk.sendPasswordResetEmail(auth, email, {
    url: `${window.location.origin}${continuePath}`,
  });
}

export async function sendFirebaseEmailVerification(firebaseUser) {
  const { authSdk } = await loadFirebaseEmailAuth();
  await authSdk.sendEmailVerification(firebaseUser, {
    url: `${window.location.origin}/verify-email`,
  });
}

export async function getFirebaseEmailUser() {
  const { auth } = await loadFirebaseEmailAuth();
  return auth.currentUser;
}

export async function refreshFirebaseEmailUser(firebaseUser) {
  const { authSdk } = await loadFirebaseEmailAuth();
  await authSdk.reload(firebaseUser);
  return firebaseUser;
}

export async function signOutFirebaseEmailUser() {
  const { auth, authSdk } = await loadFirebaseEmailAuth();
  if (auth.currentUser) await authSdk.signOut(auth);
}

export function firebaseEmailErrorMessage(error) {
  const messages = {
    "auth/operation-not-allowed": "Email/password sign-in is not enabled in Firebase Authentication.",
    "auth/unauthorized-domain": "This website domain is not authorized in Firebase Authentication.",
    "auth/user-not-found": "The email or password did not match a Firebase account.",
    "auth/email-already-in-use": "That email is already in use by a different Firebase account.",
    "auth/weak-password": "Choose a password with at least six characters for Firebase.",
    "auth/invalid-email": "Enter a valid email address.",
    "auth/invalid-credential": "The email or password did not match the Firebase account.",
    "auth/invalid-login-credentials": "The email or password did not match the Firebase account.",
    "auth/network-request-failed": "Firebase could not connect. Check your internet connection and try again.",
    "auth/too-many-requests": "Too many verification attempts. Wait a while before trying again.",
  };
  if (messages[error?.code]) return messages[error.code];
  if (error?.code) return `Firebase returned ${error.code}. Check the Firebase Authentication settings and try again.`;
  return error?.message || "Firebase email verification failed. Please try again.";
}

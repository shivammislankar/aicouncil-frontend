import { signInWithPopup, GithubAuthProvider } from "firebase/auth";
import { auth } from "./firebase";
import { apiFetch, currentIdToken } from "./http";

/**
 * GitHub sign-in via Firebase (the GitHub provider must be enabled in the
 * Firebase console). Firebase keeps the session; nothing is stored here.
 */
export async function loginWithGitHub() {
  return signInWithPopup(auth, new GithubAuthProvider());
}

async function authed(path, options = {}) {
  const response = await apiFetch(path, options);
  const data = await response.json().catch(() => ({}));
  return { response, data };
}

/**
 * Ask the backend to email a fresh 6-digit code to the signed-in account's
 * own address. The server takes the address from the ID token, never from
 * the request, so it can't be pointed at someone else's inbox.
 */
export async function requestOtp() {
  return authed("/api/auth/otp/request", { method: "POST" });
}

/**
 * requestOtp() for the pages: never throws, and turns every way a send can
 * fail into a message the visitor can act on.
 */
export async function sendVerificationCode() {
  try {
    const { response, data } = await requestOtp();
    if (response.ok) return { sent: true, error: "" };
    if (response.status === 429) {
      return { sent: false, error: data.error || "Too many codes requested. Wait a few minutes." };
    }
    if (response.status === 503) {
      return {
        sent: false,
        error: "Email verification isn't switched on yet. Your account works without it for now — head to the council.",
      };
    }
    return { sent: false, error: data.error || "Could not send a new code. Try again in a minute." };
  } catch {
    return { sent: false, error: "Could not reach the server. Check your connection and try again." };
  }
}

/** Check the code for the signed-in account's own address. */
export async function verifyOtp(code) {
  const result = await authed("/api/auth/otp/verify", {
    method: "POST",
    body: JSON.stringify({ code }),
  });
  if (result.response.ok && result.data.verified) {
    // The server marked the email verified in Firebase; refresh the ID token
    // so later requests carry email_verified=true.
    await currentIdToken(true).catch(() => null);
  }
  return result;
}

/** Tell the backend to trust this email if the sign-in arrived through GitHub. */
export async function syncOAuthProvider() {
  const result = await authed("/api/auth/oauth-sync", { method: "POST" });
  if (result.response.ok && result.data.verified) {
    await currentIdToken(true).catch(() => null);
  }
  return result;
}

/** Does this account still owe us a verified address? */
export async function verificationStatus() {
  const { data } = await authed("/api/auth/verification-status");
  return data;
}

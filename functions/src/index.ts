import * as admin from "firebase-admin";
import { onCall, HttpsError } from "firebase-functions/v2/https";

admin.initializeApp();

function assertAdmin(auth: { token?: Record<string, unknown> } | undefined) {
  if (!auth?.token || auth.token.role !== "SUPER_ADMIN") {
    throw new HttpsError("permission-denied", "Super admin required.");
  }
}

export const createUser = onCall(async (request) => {
  assertAdmin(request.auth);
  const { email, password, role, districtId, state } = request.data as {
    email: string;
    password: string;
    role: string;
    districtId?: string | null;
    state?: string;
  };
  if (!email || !password || !role) {
    throw new HttpsError("invalid-argument", "email, password and role required.");
  }
  const user = await admin.auth().createUser({ email, password, disabled: false });
  await admin.auth().setCustomUserClaims(user.uid, {
    role,
    districtId: districtId ?? null,
    state: state ?? null,
  });
  await admin.database().ref(`users/${user.uid}`).set({
    email,
    role,
    districtId: districtId ?? null,
    state: state ?? null,
    disabled: false,
    createdAt: admin.database.ServerValue.TIMESTAMP,
  });
  return { uid: user.uid };
});

export const setUserRole = onCall(async (request) => {
  assertAdmin(request.auth);
  const { uid, role } = request.data as { uid: string; role: string };
  if (!uid || !role) throw new HttpsError("invalid-argument", "uid and role required.");
  const existing = (await admin.auth().getUser(uid)).customClaims ?? {};
  await admin.auth().setCustomUserClaims(uid, { ...existing, role });
  await admin.database().ref(`users/${uid}/role`).set(role);
  return { ok: true };
});

export const setUserDisabled = onCall(async (request) => {
  assertAdmin(request.auth);
  const { uid, disabled } = request.data as { uid: string; disabled: boolean };
  if (!uid) throw new HttpsError("invalid-argument", "uid required.");
  await admin.auth().updateUser(uid, { disabled });
  await admin.database().ref(`users/${uid}/disabled`).set(Boolean(disabled));
  return { ok: true };
});
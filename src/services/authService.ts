'use client';

import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { DEMO_ACCOUNTS } from '@/constants/mumbai';
import { auth, db } from '@/lib/firebase';
import { useAppStore } from '@/store/useAppStore';
import { UserProfile, UserRole } from '@/types';

const DEMO_PASSWORD = process.env.NEXT_PUBLIC_DEMO_PASSWORD || 'TayyarDemo!2026';

export const WEB_DEMO_ACCOUNTS = DEMO_ACCOUNTS.filter((a) =>
  ['dispatcher', 'hospital', 'admin'].includes(a.role)
);

export function getHomeRouteForRole(role: UserRole): string {
  switch (role) {
    case 'dispatcher':
      return '/dispatch';
    case 'hospital':
      return '/hospital';
    case 'admin':
      return '/admin';
    default:
      return '/dispatch';
  }
}

async function fetchProfile(uid: string, email: string): Promise<UserProfile> {
  if (!db) throw new Error('Firestore not initialized');
  const snap = await getDoc(doc(db, 'users', uid));
  if (!snap.exists()) {
    throw new Error(`No role profile at users/${uid}. Run npm run seed in the mobile repo.`);
  }
  const d = snap.data() as Partial<UserProfile>;
  return {
    uid,
    email: d.email || email,
    name: d.name || email,
    role: (d.role || 'dispatcher') as UserRole,
    hospitalId: d.hospitalId,
    ambulanceId: d.ambulanceId,
  };
}

export function subscribeAuth(): () => void {
  if (!auth) {
    useAppStore.getState().setAuthReady(true);
    return () => {};
  }
  return onAuthStateChanged(auth, async (fbUser) => {
    const store = useAppStore.getState();
    if (!fbUser) {
      store.setUser(null);
      store.setIncidentsLoaded(false);
      store.setIncidents([]);
      store.setAuthReady(true);
      return;
    }
    try {
      const profile = await fetchProfile(fbUser.uid, fbUser.email || '');
      if (!['dispatcher', 'hospital', 'admin'].includes(profile.role)) {
        await firebaseSignOut(auth!);
        store.addToast({
          type: 'warning',
          title: 'Use the Tayyar Mobile app',
          detail: 'Family & Crew accounts sign in via Mobile OTP on the Expo app.',
        });
        store.setUser(null);
      } else {
        store.setUser(profile);
      }
    } catch (err) {
      store.addToast({
        type: 'error',
        title: 'Auth error',
        detail: err instanceof Error ? err.message : 'Unable to load profile.',
      });
      store.setUser(null);
    } finally {
      store.setAuthReady(true);
    }
  });
}

export async function signInWeb(email: string, password: string): Promise<UserProfile> {
  if (!auth) throw new Error('Firebase not initialized');
  const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
  const profile = await fetchProfile(cred.user.uid, cred.user.email || email);
  if (!['dispatcher', 'hospital', 'admin'].includes(profile.role)) {
    await firebaseSignOut(auth);
    throw new Error('This web portal is for Dispatcher, Hospital, and Admin roles only.');
  }
  useAppStore.getState().setUser(profile);
  return profile;
}

export async function quickWebDemoLogin(role: 'dispatcher' | 'hospital' | 'admin'): Promise<UserProfile> {
  const acc = WEB_DEMO_ACCOUNTS.find((a) => a.role === role);
  if (!acc) throw new Error(`Demo account not found for ${role}`);
  return signInWeb(acc.email, DEMO_PASSWORD);
}

export async function signOutWeb(): Promise<void> {
  if (auth) await firebaseSignOut(auth);
  const store = useAppStore.getState();
  store.setIncidentsLoaded(false);
  store.setIncidents([]);
  store.setUser(null);
}

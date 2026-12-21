'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from 'react';
import {
  createUserWithEmailAndPassword,
  onAuthStateChanged,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signOut as firebaseSignOut,
  updateProfile,
  type User,
} from 'firebase/auth';
import {
  doc,
  getDoc,
  serverTimestamp,
  setDoc,
  updateDoc,
} from 'firebase/firestore';
import { getFirebaseClient, isFirebaseConfigured } from '@/lib/firebase';
import { isSafeAvatarDataUrl } from '@/lib/avatar';

// TODO(security): ToolJinie runs as a static GitHub Pages SPA. Firebase Web SDK
// stores its own short-lived signed ID/refresh tokens in IndexedDB rather than
// custom HttpOnly cookies (no custom user-auth BFF DB). Admin authentication
// strictly uses __Host-tj_admin HttpOnly; Secure; SameSite=None cookies + CSRF.
// TODO(security): Consider enabling MFA / Google OAuth in Firebase Console.

export interface UserProfile {
  uid: string;
  fullName: string;
  age: number | null;
  email: string;
  avatarDataUrl: string | null;
}

interface AuthContextValue {
  user: User | null;
  profile: UserProfile | null;
  loading: boolean;
  firebaseReady: boolean;
  signUp: (params: {
    fullName: string;
    age: number;
    email: string;
    password: string;
    avatarDataUrl?: string | null;
  }) => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  resetPassword: (email: string) => Promise<void>;
  updateAvatar: (avatarDataUrl: string | null) => Promise<void>;
  updateUserProfile: (params: { fullName: string; age: number }) => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function friendlyAuthError(err: unknown): string {
  const code =
    typeof err === 'object' && err !== null && 'code' in err
      ? String((err as { code?: string }).code || '')
      : '';
  switch (code) {
    case 'auth/email-already-in-use':
      return 'An account with this email already exists. Please sign in instead.';
    case 'auth/invalid-email':
      return 'Please enter a valid email address.';
    case 'auth/weak-password':
      return 'Please choose a stronger password (at least 8 characters).';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return 'Invalid email or password.';
    case 'auth/too-many-requests':
      return 'Too many attempts. Please wait a minute and try again.';
    case 'auth/network-request-failed':
      return 'Network error. Please check your internet connection.';
    default:
      return err instanceof Error ? err.message : 'Something went wrong. Please try again.';
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [profile, setProfile] = useState<UserProfile | null>(null);
  const [loading, setLoading] = useState(true);
  const firebaseReady = isFirebaseConfigured();

  const loadUserProfile = useCallback(async (firebaseUser: User) => {
    const client = getFirebaseClient();
    if (!client) return;
    const fallbackProfile: UserProfile = {
      uid: firebaseUser.uid,
      fullName: firebaseUser.displayName || 'ToolJinie User',
      age: null,
      email: firebaseUser.email || '',
      avatarDataUrl: null,
    };
    try {
      const snap = await getDoc(doc(client.db, 'users', firebaseUser.uid));
      if (snap.exists()) {
        const data = snap.data() as Record<string, unknown>;
        const rawAvatar =
          typeof data.avatarDataUrl === 'string' && isSafeAvatarDataUrl(data.avatarDataUrl)
            ? data.avatarDataUrl
            : null;
        setProfile({
          uid: firebaseUser.uid,
          fullName:
            typeof data.fullName === 'string' && data.fullName.trim()
              ? data.fullName.trim()
              : fallbackProfile.fullName,
          age: typeof data.age === 'number' ? data.age : null,
          email:
            typeof data.email === 'string' ? data.email : fallbackProfile.email,
          avatarDataUrl: rawAvatar,
        });
      } else {
        setProfile(fallbackProfile);
      }
    } catch {
      setProfile(fallbackProfile);
    }
  }, []);

  useEffect(() => {
    const client = getFirebaseClient();
    if (!client) {
      setLoading(false);
      return;
    }
    const unsub = onAuthStateChanged(client.auth, (firebaseUser) => {
      setUser(firebaseUser);
      if (firebaseUser) {
        void loadUserProfile(firebaseUser).finally(() => setLoading(false));
      } else {
        setProfile(null);
        setLoading(false);
      }
    });
    return () => unsub();
  }, [loadUserProfile]);

  const signUp = useCallback(
    async ({
      fullName,
      age,
      email,
      password,
      avatarDataUrl = null,
    }: {
      fullName: string;
      age: number;
      email: string;
      password: string;
      avatarDataUrl?: string | null;
    }) => {
      const client = getFirebaseClient();
      if (!client) {
        throw new Error('Account registration is temporarily unavailable. Please try again soon.');
      }
      const cleanName = fullName.trim();
      const cleanEmail = email.trim().toLowerCase();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new Error('Full name must be between 2 and 80 characters.');
      }
      if (!Number.isInteger(age) || age < 13 || age > 120) {
        throw new Error('Please enter a valid age between 13 and 120.');
      }
      if (password.length < 8 || password.length > 128) {
        throw new Error('Password must be between 8 and 128 characters.');
      }
      const safeAvatar =
        avatarDataUrl && isSafeAvatarDataUrl(avatarDataUrl) ? avatarDataUrl : null;

      try {
        const cred = await createUserWithEmailAndPassword(client.auth, cleanEmail, password);
        await updateProfile(cred.user, { displayName: cleanName });
        await setDoc(doc(client.db, 'users', cred.user.uid), {
          fullName: cleanName,
          age,
          email: cleanEmail,
          avatarDataUrl: safeAvatar,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        setProfile({
          uid: cred.user.uid,
          fullName: cleanName,
          age,
          email: cleanEmail,
          avatarDataUrl: safeAvatar,
        });
      } catch (err) {
        throw new Error(friendlyAuthError(err));
      }
    },
    []
  );

  const signIn = useCallback(async (email: string, password: string) => {
    const client = getFirebaseClient();
    if (!client) {
      throw new Error('Sign-in is temporarily unavailable. Please try again soon.');
    }
    try {
      const cred = await signInWithEmailAndPassword(
        client.auth,
        email.trim().toLowerCase(),
        password
      );
      await loadUserProfile(cred.user);
    } catch (err) {
      throw new Error(friendlyAuthError(err));
    }
  }, [loadUserProfile]);

  const resetPassword = useCallback(async (email: string) => {
    const client = getFirebaseClient();
    if (!client) {
      throw new Error('Password reset is temporarily unavailable. Please try again soon.');
    }
    try {
      await sendPasswordResetEmail(client.auth, email.trim().toLowerCase());
    } catch (err) {
      // Avoid account enumeration on password reset errors
      const code =
        typeof err === 'object' && err !== null && 'code' in err
          ? String((err as { code?: string }).code || '')
          : '';
      if (code === 'auth/user-not-found') {
        return;
      }
      throw new Error(friendlyAuthError(err));
    }
  }, []);

  const updateAvatar = useCallback(
    async (avatarDataUrl: string | null) => {
      const client = getFirebaseClient();
      if (!client || !user) {
        throw new Error('Please sign in to update your profile photo.');
      }
      const safeAvatar =
        avatarDataUrl && isSafeAvatarDataUrl(avatarDataUrl) ? avatarDataUrl : null;
      if (avatarDataUrl && !safeAvatar) {
        throw new Error('Invalid profile photo format.');
      }
      await updateDoc(doc(client.db, 'users', user.uid), {
        avatarDataUrl: safeAvatar,
        updatedAt: serverTimestamp(),
      });
      setProfile((prev) =>
        prev
          ? { ...prev, avatarDataUrl: safeAvatar }
          : {
              uid: user.uid,
              fullName: user.displayName || 'ToolJinie User',
              age: null,
              email: user.email || '',
              avatarDataUrl: safeAvatar,
            }
      );
    },
    [user]
  );

  const updateUserProfile = useCallback(
    async ({ fullName, age }: { fullName: string; age: number }) => {
      const client = getFirebaseClient();
      if (!client || !user) {
        throw new Error('Please sign in to edit your profile.');
      }
      const cleanName = fullName.trim();
      if (cleanName.length < 2 || cleanName.length > 80) {
        throw new Error('Full name must be between 2 and 80 characters.');
      }
      if (!Number.isInteger(age) || age < 13 || age > 120) {
        throw new Error('Please enter a valid age between 13 and 120.');
      }
      await updateProfile(user, { displayName: cleanName });
      await setDoc(
        doc(client.db, 'users', user.uid),
        {
          fullName: cleanName,
          age,
          email: user.email || '',
          updatedAt: serverTimestamp(),
        },
        { merge: true }
      );
      setProfile((prev) =>
        prev
          ? { ...prev, fullName: cleanName, age }
          : {
              uid: user.uid,
              fullName: cleanName,
              age,
              email: user.email || '',
              avatarDataUrl: null,
            }
      );
    },
    [user]
  );

  const signOut = useCallback(async () => {
    const client = getFirebaseClient();
    try {
      if (client) {
        await firebaseSignOut(client.auth);
      }
    } finally {
      setUser(null);
      setProfile(null);
      window.location.href = '/';
    }
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        profile,
        loading,
        firebaseReady,
        signUp,
        signIn,
        resetPassword,
        updateAvatar,
        updateUserProfile,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within AuthProvider');
  }
  return ctx;
}

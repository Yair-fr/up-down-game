// firebase.js — Anonymous Auth + Firestore (runs, scores). Data contract: firestore.rules.
// The modular SDK is loaded from Google's CDN with a pinned version (no build step).
import { firebaseConfig } from './firebase-config.js';

const SDK = 'https://www.gstatic.com/firebasejs/13.4.0';
const LEADERBOARD_SIZE = 10;

let fs = null;      // firestore module namespace
let db = null;
let auth = null;
let user = null;

// Dev only: http://localhost:5000/?emulator talks to the local Auth/Firestore emulators.
const USE_EMULATOR = ['localhost', '127.0.0.1'].includes(location.hostname)
  && new URLSearchParams(location.search).has('emulator');
const config = USE_EMULATOR
  ? { apiKey: 'demo-key', authDomain: 'localhost', projectId: 'demo-updown', appId: 'demo-app' }
  : firebaseConfig;

export const isConfigured = () =>
  !!config?.apiKey && !String(config.apiKey).includes('REPLACE_ME');

/** Initialises Firebase and signs in anonymously. Returns the uid, or null if offline/unconfigured. */
export async function init() {
  if (!isConfigured()) {
    console.warn('[firebase] firebase-config.js still has placeholders: leaderboard disabled');
    return null;
  }
  try {
    const [{ initializeApp }, authMod, fsMod] = await Promise.all([
      import(`${SDK}/firebase-app.js`),
      import(`${SDK}/firebase-auth.js`),
      import(`${SDK}/firebase-firestore.js`),
    ]);
    fs = fsMod;
    const app = initializeApp(config);
    auth = authMod.getAuth(app);
    db = fs.getFirestore(app);
    if (USE_EMULATOR) {
      authMod.connectAuthEmulator(auth, 'http://127.0.0.1:9099', { disableWarnings: true });
      fs.connectFirestoreEmulator(db, '127.0.0.1', 8080);
      console.info('[firebase] using local emulators');
    }
    const cred = await authMod.signInAnonymously(auth);
    user = cred.user;
    console.info('[firebase] signed in anonymously');
    return user.uid;
  } catch (e) {
    console.error('[firebase] init failed', e);
    user = null;
    return null;
  }
}

export const ready = () => !!(db && user);
export const uid = () => user?.uid ?? null;

/** My stored best (or null). */
export async function getMyScore() {
  if (!ready()) return null;
  const snap = await fs.getDoc(fs.doc(db, 'scores', user.uid));
  return snap.exists() ? snap.data() : null;
}

/** Marks the start of a game; returns the server timestamp the rules will compare against. */
export async function startRun() {
  if (!ready()) return null;
  const ref = fs.doc(db, 'runs', user.uid);
  await fs.setDoc(ref, { startedAt: fs.serverTimestamp() });
  const snap = await fs.getDocFromServer(ref);
  return snap.data()?.startedAt ?? null;
}

/**
 * Saves the score if it beats the stored best. Returns one of:
 * 'saved' | 'not-better' | 'offline' | 'rejected'.
 */
export async function submitScore({ nickname, score, runStartedAt, previousBest }) {
  if (!ready() || !runStartedAt) return 'offline';
  if (previousBest != null && score <= previousBest) return 'not-better';
  try {
    await fs.setDoc(fs.doc(db, 'scores', user.uid), {
      nickname,
      score,
      runStartedAt,
      updatedAt: fs.serverTimestamp(),
    });
    return 'saved';
  } catch (e) {
    console.error('[firebase] score rejected', e?.code, e?.message);
    return e?.code === 'permission-denied' ? 'rejected' : 'offline';
  }
}

/** Top N rows: [{uid, nickname, score}]. Public read; the rules require a limit. */
export async function getLeaderboard(n = LEADERBOARD_SIZE) {
  if (!db) return null;
  const q = fs.query(fs.collection(db, 'scores'), fs.orderBy('score', 'desc'), fs.limit(n));
  const snap = await fs.getDocs(q);
  return snap.docs.map((d) => ({ uid: d.id, nickname: d.data().nickname, score: d.data().score }));
}

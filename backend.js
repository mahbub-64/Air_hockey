// Everything that talks to Firebase lives here.
import { firebaseConfig } from "./config.js";

const V = "13.5.1";
const load = m => import(`https://www.gstatic.com/firebasejs/${V}/firebase-${m}.js`);

export async function createBackend() {
  if (!firebaseConfig.apiKey) return null;
  const [app, au, db] = await Promise.all([load("app"), load("auth"), load("database")]);
  const fb = app.initializeApp(firebaseConfig);
  const auth = au.getAuth(fb), data = db.getDatabase(fb);
  const r = p => db.ref(data, p);
  return {
    onUser: cb => au.onAuthStateChanged(auth, cb),
    signIn: (e, p) => au.signInWithEmailAndPassword(auth, e, p),
    signUp: async (e, p, name) => {
      const { user } = await au.createUserWithEmailAndPassword(auth, e, p);
      await au.updateProfile(user, { displayName: name });
      await db.set(r(`users/${user.uid}`), { name });
    },
    google: () => au.signInWithPopup(auth, new au.GoogleAuthProvider()),
    signOut: () => au.signOut(auth),
    get: async p => (await db.get(r(p))).val(),
    set: (p, v) => db.set(r(p), v),
    remove: p => db.remove(r(p)),
    on: (p, cb) => db.onValue(r(p), s => cb(s.val())),
    transaction: (p, fn) => db.runTransaction(r(p), fn, { applyLocally: false }),
    removeOnDisconnect: p => db.onDisconnect(r(p)).remove(),
    setOnDisconnect: (p, v) => db.onDisconnect(r(p)).set(v),
    cancelDisconnect: p => db.onDisconnect(r(p)).cancel(),
    newId: p => db.push(r(p)).key
  };
}

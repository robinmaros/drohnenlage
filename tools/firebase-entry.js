// Wird mit esbuild zu public/vendor/firebase.js gebündelt (npm run build:vendor)
export { initializeApp } from 'firebase/app';
export { getAuth, signInAnonymously, onAuthStateChanged, connectAuthEmulator } from 'firebase/auth';
export {
  getDatabase, ref, child, get, set, update, push, remove, onValue, onChildAdded, onChildChanged, onChildRemoved,
  onDisconnect, serverTimestamp, query, limitToLast, connectDatabaseEmulator,
} from 'firebase/database';

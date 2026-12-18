import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { connectAuthEmulator, getAuth } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import {
    connectFirestoreEmulator, doc, getDocFromServer, getFirestore, onSnapshot, runTransaction
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { avatarImage, homeTreeStatus, nonNegativeInteger, normalizeSave, settleHomeTree } from './game-progress.js?v=home-tree-1';

const firebaseConfig = {
    apiKey: "AIzaSyDFCGFnL3pNfrHiwqCZkXapdhC5bKmg_SE",
    authDomain: "time-gate-game.firebaseapp.com",
    projectId: "time-gate-game",
    storageBucket: "time-gate-game.firebasestorage.app",
    messagingSenderId: "789791906588",
    appId: "1:789791906588:web:5bf53149ff3b14de9178d9"
};

const local = ['127.0.0.1', 'localhost'].includes(window.location.hostname);
const emulatorSetting = new URLSearchParams(window.location.search).get('emulator');
if (local && emulatorSetting !== null) {
    sessionStorage.setItem('goom:emulator', emulatorSetting);
}
const useEmulator = local && sessionStorage.getItem('goom:emulator') === '1';
const config = useEmulator ? { ...firebaseConfig, projectId: 'demo-goom' } : firebaseConfig;
const app = getApps()[0] || initializeApp(config);
export const auth = getAuth(app);
export const db = getFirestore(app);
if (useEmulator) {
    connectAuthEmulator(auth, 'http://127.0.0.1:9099');
    connectFirestoreEmulator(db, '127.0.0.1', 8080);
}

export async function readPlayerModeration(uid) {
    const snapshot = await getDocFromServer(doc(db, 'playerModeration', uid));
    return snapshot.data() ?? null;
}

let moderationListener;
export async function activePlayer() {
    await auth.authStateReady();
    const user = auth.currentUser;
    if (!user) {
        window.location.replace('login.html');
        return null;
    }
    if (await readPlayerModeration(user.uid)) {
        window.location.replace('login.html');
        return null;
    }
    moderationListener?.();
    moderationListener = onSnapshot(doc(db, 'playerModeration', user.uid), { includeMetadataChanges: true }, snapshot => {
        if (!snapshot.metadata.fromCache && snapshot.exists() && auth.currentUser?.uid === user.uid) {
            window.location.replace('login.html');
        }
    }, error => console.error('Ошибка проверки доступа к игре:', error));
    return { user, reference: doc(db, 'users', user.uid) };
}

export async function readGameSave(reference) {
    const snapshot = await getDocFromServer(reference);
    if (!snapshot.exists()) {
        window.location.replace('login.html');
        return null;
    }
    const data = normalizeSave(snapshot.data());
    if (!settleHomeTree(data, Date.now())) return data;
    return (await updateGameSave(reference, () => null)).data;
}

export async function updateGameSave(reference, edit) {
    const now = Date.now();
    return runTransaction(db, async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists()) throw new Error('Сохранение не найдено.');
        const data = normalizeSave(snapshot.data());
        const payout = settleHomeTree(data, now);
        const current = payout ? { ...data, ...payout } : data;
        const patch = edit(current, now);
        const updated = patch ? { ...current, ...patch } : current;
        const planting = !current.homeSlotId && patch?.homeSlotId ? settleHomeTree(updated, now) : null;
        if (payout || patch) transaction.update(reference, { ...payout, ...patch, ...planting });
        return { data: planting ? { ...updated, ...planting } : updated, changed: Boolean(patch) };
    });
}

export async function isMapAdmin(user, refresh = false) {
    try {
        const { claims } = await user.getIdTokenResult(refresh);
        return claims.admin === true;
    } catch (error) {
        console.error('Не удалось проверить права редактора карты:', error);
        return false;
    }
}

export function publicPlayerProfile(data) {
    const { level: homeTreeLevel } = homeTreeStatus(data);
    return {
        userName: String(data.userName || 'Игрок').slice(0, 15),
        cityName: String(data.cityName || '').slice(0, 24),
        avatar: avatarImage(data.avatar),
        epochLevel: data.epochLevel,
        homeSlotId: nonNegativeInteger(data.homeSlotId),
        lastActiveAt: nonNegativeInteger(data.lastActiveAt),
        ...(homeTreeLevel ? { homeTreeLevel } : {})
    };
}

export async function syncPublicProfile(reference) {
    try {
        const profile = doc(db, 'publicPlayers', reference.id);
        await runTransaction(db, async transaction => {
            const snapshot = await transaction.get(reference);
            if (!snapshot.exists()) return;
            transaction.set(profile, publicPlayerProfile(normalizeSave(snapshot.data())));
        });
    } catch (error) {
        console.error('Не удалось обновить публичный профиль:', error);
    }
}

export function showLoadError(container, retry) {
    const message = document.createElement('span');
    message.textContent = 'Не удалось загрузить сохранение.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-button ui-button-primary';
    button.textContent = 'Повторить';
    button.addEventListener('click', () => {
        container.textContent = 'Загрузка…';
        retry();
    }, { once: true });
    const content = document.createElement('div');
    content.setAttribute('role', 'alert');
    content.className = 'ui-load-error';
    content.append(message, button);
    container.replaceChildren(content);
}

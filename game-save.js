import { getApps, initializeApp } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-app.js';
import { connectAuthEmulator, getAuth } from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-auth.js';
import {
    connectFirestoreEmulator, doc, getDocFromServer, getFirestore, onSnapshot, runTransaction
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import {
    avatarImage, discoverMapPlayer, featuredGateCard, homeTreeStage, homeTreeStatus, miningStatus, newPlayerSave,
    nonNegativeInteger, normalizeSave, restoreMissingStarterSand, settleHomeTree
} from './game-progress.js?v=veyra-time-tower-1';
import { startOnlineMineIncome } from './ui/mine-income.js?v=veyra-level-rewards-1';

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

const adminTestKey = 'goom:admin-test-user';

export function adminTestSelected(uid) {
    return !!uid && sessionStorage.getItem(adminTestKey) === uid;
}

export function selectAdminTest(uid, enabled) {
    if (enabled && uid) sessionStorage.setItem(adminTestKey, uid);
    else sessionStorage.removeItem(adminTestKey);
}

export async function playerSaveLocation(user) {
    const testMode = adminTestSelected(user.uid) && await isMapAdmin(user);
    const reference = doc(db, testMode ? 'adminTestSaves' : 'users', user.uid);
    if (testMode && !(await getDocFromServer(reference)).exists()) {
        await runTransaction(db, async transaction => {
            if (!(await transaction.get(reference)).exists()) {
                transaction.set(reference, { ...newPlayerSave(), userName: 'Тестовый игрок' });
            }
        });
    }
    return { reference, testMode };
}

let moderationListener;
let activeSavePath;
let setMiningIncomeEnabled;
let onMiningAttempt;

function updateMiningIncome(reference, data) {
    if (reference.path !== activeSavePath) return;
    const enabled = Boolean(miningStatus(data).automaticSand);
    if (setMiningIncomeEnabled) {
        setMiningIncomeEnabled(enabled);
        return;
    }
    if (!enabled) return;
    setMiningIncomeEnabled = startOnlineMineIncome(reference, updateGameSave, sandCount => {
        document.dispatchEvent(new CustomEvent('veyra:mine-balance', { detail: sandCount }));
    }, onMiningAttempt);
}

export async function activePlayer({ onMineAttempt } = {}) {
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
    const location = await playerSaveLocation(user);
    activeSavePath = location.reference.path;
    onMiningAttempt = onMineAttempt;
    if (location.testMode && !document.getElementById('admin-test-return')) {
        const link = document.createElement('a');
        link.id = 'admin-test-return';
        link.className = 'admin-test-return';
        link.href = 'login.html';
        link.textContent = 'DEV';
        link.setAttribute('aria-label', 'Вернуться в панель тестирования');
        (document.getElementById('game-frame') || document.body).append(link);
    }
    return { user, ...location };
}

function starterSandCredit(reference, data) {
    const user = auth.currentUser;
    if (reference.parent.id !== 'users' || user?.uid !== reference.id) return null;
    return restoreMissingStarterSand(data, user.metadata.creationTime);
}

export async function readGameSave(reference) {
    const snapshot = await getDocFromServer(reference);
    if (!snapshot.exists()) {
        window.location.replace('login.html');
        return null;
    }
    const data = normalizeSave(snapshot.data());
    if (!starterSandCredit(reference, data) && !settleHomeTree(data, Date.now())) {
        updateMiningIncome(reference, data);
        return data;
    }
    return (await updateGameSave(reference, () => null)).data;
}

export async function updateGameSave(reference, edit) {
    const now = Date.now();
    const result = await runTransaction(db, async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists()) throw new Error('Сохранение не найдено.');
        const data = normalizeSave(snapshot.data());
        const starter = starterSandCredit(reference, data);
        const credited = starter ? { ...data, ...starter } : data;
        const payout = settleHomeTree(credited, now);
        const current = payout ? { ...credited, ...payout } : credited;
        const patch = await edit(current, now, transaction);
        const updated = patch ? { ...current, ...patch } : current;
        const planting = !current.homeSlotId && patch?.homeSlotId ? settleHomeTree(updated, now) : null;
        if (starter || payout || patch) transaction.update(reference, { ...starter, ...payout, ...patch, ...planting });
        return { data: planting ? { ...updated, ...planting } : updated, changed: Boolean(patch) };
    });
    updateMiningIncome(reference, result.data);
    return result;
}

export function discoverPlayerHome(reference, playerId, expectedEpoch) {
    return updateGameSave(reference, async (data, _now, transaction) => {
        if (reference.id === playerId || data.epochLevel !== expectedEpoch) return null;
        const patch = discoverMapPlayer(data, playerId, { free: reference.parent.id === 'adminTestSaves' });
        if (!patch) return null;
        const player = await transaction.get(doc(db, 'publicPlayers', playerId));
        return player.exists() && nonNegativeInteger(player.data().homeSlotId) > 0 ? patch : null;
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
        ...(homeTreeLevel ? { homeTreeLevel } : {}),
        ...(homeTreeStage(homeTreeLevel, data.homeTree?.replanted === true) === '1b' ? { homeTreeReplanted: true } : {})
    };
}

export async function syncPublicProfile(reference) {
    if (reference.parent.id !== 'users') return;
    const profile = doc(db, 'publicPlayers', reference.id);
    let publishingDrop = false;
    const sync = includeDrop => runTransaction(db, async transaction => {
        const snapshot = await transaction.get(reference);
        if (!snapshot.exists()) return;
        const data = normalizeSave(snapshot.data());
        if (includeDrop && !data.gateDrop) {
            const lastCard = data.eventCollection.findLast(card => featuredGateCard(card, 0));
            const legacyDrop = featuredGateCard(lastCard, 0);
            if (legacyDrop) {
                data.gateDrop = legacyDrop;
                transaction.update(reference, { gateDrop: legacyDrop });
            }
        }
        const fields = publicPlayerProfile(data);
        const drop = includeDrop ? featuredGateCard(data.gateDrop, data.gateDrop?.at) : null;
        publishingDrop = Boolean(drop);
        if (drop) fields.gateDrop = drop;
        transaction.set(profile, fields);
    });
    try {
        try {
            await sync(true);
        } catch (error) {
            // Older rules accept only the existing profile fields during rollout.
            if (!publishingDrop || error.code !== 'permission-denied') throw error;
            await sync(false);
        }
    } catch (error) {
        console.error('Не удалось обновить публичный профиль:', error);
    }
}

export function showLoadError(container, retry) {
    const message = document.createElement('span');
    message.textContent = 'Не удалось загрузить сохранение.';
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'ui-icon-btn ui-button-primary';
    button.title = 'Повторить';
    button.setAttribute('aria-label', button.title);
    const icon = document.createElement('span');
    icon.className = 'ui-icon';
    icon.setAttribute('aria-hidden', 'true');
    icon.textContent = 'replay';
    button.append(icon);
    const wordmark = container.querySelector('.veyra-wordmark');
    button.addEventListener('click', () => {
        content.remove();
        if (wordmark) wordmark.hidden = false;
        retry();
    }, { once: true });
    const content = document.createElement('div');
    content.setAttribute('role', 'alert');
    content.className = 'ui-load-error';
    content.append(message, button);
    if (wordmark) wordmark.hidden = true;
    container.append(content);
}

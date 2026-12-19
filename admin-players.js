import {
    collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp
} from 'https://www.gstatic.com/firebasejs/10.11.0/firebase-firestore.js';
import { auth, db, isMapAdmin, publicPlayerProfile } from './game-save.js?v=veyra-level-rewards-1';
import { awardProgress, normalizeSave } from './game-progress.js?v=veyra-people-1';
import { showNotice } from './ui/notice.js?v=veyra-dialogs-1';

const byId = id => document.getElementById(id);
const search = byId('admin-player-search');
const list = byId('admin-player-list');
const more = byId('admin-player-more');
const notice = byId('admin-player-notice');
const details = byId('admin-player-details');
const prize = byId('admin-player-prize');
const ban = byId('admin-player-ban');
const remove = byId('admin-player-remove');
const pageSize = 40;
const statusNames = { active: 'Активен', banned: 'Заблокирован', removed: 'Удалён' };

let players = [];
let selected = null;
let visibleCount = pageSize;
let busy = false;

function playerRefs(uid) {
    if (!uid || uid.includes('/') || uid.length > 128 || uid === auth.currentUser?.uid) {
        throw new Error('Выберите другой игровой аккаунт.');
    }
    return {
        save: doc(db, 'users', uid),
        profile: doc(db, 'publicPlayers', uid),
        moderation: doc(db, 'playerModeration', uid)
    };
}

function playerSummary(uid, save, moderation) {
    return {
        uid,
        userName: moderation?.userName || publicPlayerProfile(save).userName,
        status: moderation?.status || 'active',
        sandCount: save.sandCount,
        epochLevel: save.epochLevel,
        currentXP: save.currentXP
    };
}

async function loadPlayer(uid) {
    const refs = playerRefs(uid);
    const [snapshot, status] = await Promise.all([getDocFromServer(refs.save), getDocFromServer(refs.moderation)]);
    if (!snapshot.exists() && !status.exists()) throw new Error('Игрок с таким UID не найден.');
    return playerSummary(uid, normalizeSave(snapshot.data() || {}), status.data());
}

async function changeModeration(player, action) {
    const refs = playerRefs(player.uid);
    return runTransaction(db, async transaction => {
        const [snapshot, status] = await Promise.all([transaction.get(refs.save), transaction.get(refs.moderation)]);
        const moderation = status.data();
        if (!snapshot.exists() || moderation?.status === 'removed') throw new Error('Игрок уже удалён.');
        const save = normalizeSave(snapshot.data());
        const profile = publicPlayerProfile(save);
        if (action === 'unban') {
            if (moderation?.status !== 'banned') throw new Error('Блокировка уже снята.');
            transaction.delete(refs.moderation);
            if (profile.homeSlotId) transaction.set(refs.profile, profile);
            return playerSummary(player.uid, save);
        }
        if (action === 'ban' && moderation?.status === 'banned') throw new Error('Игрок уже заблокирован.');
        const next = {
            status: action === 'remove' ? 'removed' : 'banned',
            userName: moderation?.userName || profile.userName,
            updatedAt: serverTimestamp()
        };
        transaction.set(refs.moderation, next);
        transaction.delete(refs.profile);
        if (action === 'remove') transaction.delete(refs.save);
        return playerSummary(player.uid, save, next);
    });
}

async function grantPrize(player, sand, xp) {
    if (![sand, xp].every(value => Number.isSafeInteger(value) && value >= 0 && value <= 1000000) || !(sand || xp)) {
        throw new Error('Укажите целое количество песчинок или XP от 1 до 1 000 000.');
    }
    const refs = playerRefs(player.uid);
    return runTransaction(db, async transaction => {
        const [snapshot, profile] = await Promise.all([transaction.get(refs.save), transaction.get(refs.profile)]);
        if (!snapshot.exists()) throw new Error('Приз можно выдать активному игроку.');
        const save = normalizeSave(snapshot.data());
        const patch = xp ? awardProgress(save, xp, sand) : { sandCount: save.sandCount + sand };
        if (!Object.values(patch).every(value => Number.isSafeInteger(value))) {
            throw new Error('После начисления баланс превысит допустимое значение.');
        }
        transaction.update(refs.save, patch);
        if (profile.exists() && patch.epochLevel > save.epochLevel) {
            transaction.update(refs.profile, { epochLevel: patch.epochLevel });
        }
        return playerSummary(player.uid, { ...save, ...patch });
    });
}

function filteredPlayers() {
    const query = search.value.trim().toLocaleLowerCase('ru');
    return players.filter(player => player.uid !== auth.currentUser?.uid &&
        (player.userName.toLocaleLowerCase('ru').includes(query) || player.uid.toLowerCase().includes(query)));
}

function renderList() {
    const matching = filteredPlayers();
    list.replaceChildren(...matching.slice(0, visibleCount).map(player => {
        const row = document.createElement('li');
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'ui-button admin-player-row';
        button.disabled = busy;
        const name = document.createElement('strong');
        name.textContent = player.userName;
        const status = document.createElement('span');
        status.textContent = statusNames[player.status];
        button.append(name, status);
        button.addEventListener('click', () => selectPlayer(player.uid));
        row.appendChild(button);
        return row;
    }));
    more.hidden = matching.length <= visibleCount;
    more.disabled = busy;
}

function renderDetails() {
    details.hidden = !selected;
    if (!selected) return;
    const { userName, uid, status, sandCount, epochLevel, currentXP } = selected;
    byId('admin-player-name').textContent = userName;
    byId('admin-player-uid').textContent = uid;
    byId('admin-player-status').textContent = status === 'removed'
        ? statusNames[status]
        : `${statusNames[status]} · Эпоха ${epochLevel} · ${sandCount} песчинок · ${currentXP} XP`;
    prize.hidden = status !== 'active';
    ban.hidden = status === 'removed';
    ban.textContent = status === 'banned' ? 'Снять бан' : 'Забанить';
    remove.hidden = status === 'removed';
    details.querySelectorAll('button, input').forEach(control => { control.disabled = busy; });
}

function setSelected(player) {
    selected = player;
    const index = players.findIndex(item => item.uid === player.uid);
    if (index >= 0) players[index] = player;
    else players.push(player);
}

async function perform(action) {
    if (busy) return;
    busy = true;
    notice.textContent = 'Загрузка…';
    renderList();
    renderDetails();
    try {
        notice.textContent = await action();
    } catch (error) {
        if (error.code) {
            console.error('Ошибка управления игроком:', error);
            notice.textContent = error.code === 'permission-denied' ? 'Доступ к действию закрыт.' : 'Действие не удалось выполнить.';
        } else {
            notice.textContent = error.message;
        }
    } finally {
        busy = false;
        renderList();
        renderDetails();
    }
}

function selectPlayer(uid) {
    return perform(async () => {
        selected = null;
        renderDetails();
        setSelected(await loadPlayer(uid));
        prize.reset();
        return '';
    });
}

search.addEventListener('input', () => {
    visibleCount = pageSize;
    renderList();
});
byId('admin-player-search-form').addEventListener('submit', event => {
    event.preventDefault();
    if (busy) return;
    const value = search.value.trim();
    if (!value) return;
    const matching = filteredPlayers();
    if (matching.length === 1) void selectPlayer(matching[0].uid);
    else if (!matching.length) void selectPlayer(value);
});
more.addEventListener('click', () => {
    visibleCount += pageSize;
    renderList();
});
ban.addEventListener('click', () => {
    if (!selected) return;
    void perform(async () => {
        const unban = selected.status === 'banned';
        if (!unban && !await showNotice(`Заблокировать доступ игроку «${selected.userName}»?`, {
            title: 'Блокировка игрока', actionLabel: 'Заблокировать', danger: true
        })) return '';
        setSelected(await changeModeration(selected, unban ? 'unban' : 'ban'));
        return unban ? 'Блокировка снята.' : 'Игрок заблокирован.';
    });
});
remove.addEventListener('click', () => {
    if (!selected) return;
    void perform(async () => {
        if (!await showNotice(`Удалить игрока «${selected.userName}» и его игровое сохранение навсегда?`, {
            title: 'Удаление игрока', actionLabel: 'Удалить игрока', danger: true
        })) return '';
        setSelected(await changeModeration(selected, 'remove'));
        return 'Игрок удалён.';
    });
});
prize.addEventListener('submit', event => {
    event.preventDefault();
    if (!selected) return;
    const sand = Number(byId('admin-prize-sand').value);
    const xp = Number(byId('admin-prize-xp').value);
    void perform(async () => {
        setSelected(await grantPrize(selected, sand, xp));
        prize.reset();
        return 'Приз начислен.';
    });
});

export async function openPlayerAdmin() {
    const user = auth.currentUser;
    if (!user || !await isMapAdmin(user) || auth.currentUser?.uid !== user.uid) return;
    window.switchScreen('screen-players');
    search.focus();
    await perform(async () => {
        const [profiles, statuses] = await Promise.all([
            getDocsFromServer(collection(db, 'publicPlayers')),
            getDocsFromServer(collection(db, 'playerModeration'))
        ]);
        const entries = new Map(profiles.docs.map(item => [
            item.id, { uid: item.id, userName: item.data().userName, status: 'active' }
        ]));
        statuses.forEach(item => entries.set(item.id, {
            uid: item.id, userName: item.data().userName, status: item.data().status
        }));
        players = [...entries.values()].sort((a, b) => a.userName.localeCompare(b.userName, 'ru'));
        selected = null;
        visibleCount = pageSize;
        return filteredPlayers().length ? '' : 'Игроки не найдены.';
    });
}

import { claimOnlineMineIncome } from '../game-progress.js?v=veyra-level-rewards-1';

const secondsPerBatch = 5;
const maximumPending = 30;
const nowSecond = () => Math.floor(Date.now() / 1000);

export function startOnlineMineIncome(reference, commit, onBalance, onAttempt) {
    const key = `veyra:mine-income:${reference.path}`;
    let pending = [];
    try {
        const carried = JSON.parse(sessionStorage.getItem(key) || '[]');
        if (Array.isArray(carried)) {
            pending = carried.slice(-maximumPending).filter(attempt =>
                Number.isSafeInteger(attempt?.second) && Number.isFinite(attempt.roll)
            );
        }
    } catch {}

    let next = document.hidden ? null : nowSecond() + 1;
    let saving = false;
    let enabled = true;

    function rememberPending() {
        try {
            if (pending.length) sessionStorage.setItem(key, JSON.stringify(pending));
            else sessionStorage.removeItem(key);
        } catch {}
    }

    function collect(animate = false) {
        if (next === null) return;
        const second = nowSecond();
        if (second < next) return;
        // A suspended browser or a sleeping machine does not count as active play.
        if (navigator.onLine && second - next < secondsPerBatch) {
            for (; next <= second; next++) pending.push({ second: next, roll: Math.random() });
            pending = pending.slice(-maximumPending);
            rememberPending();
            if (animate) onAttempt?.(pending.at(-1).roll);
        }
        next = second + 1;
    }

    async function flush() {
        if (saving || !pending.length || !navigator.onLine) return;
        const batch = pending.slice();
        saving = true;
        try {
            const result = await commit(reference, (data, now) => claimOnlineMineIncome(data, now, batch));
            const last = batch.at(-1).second;
            pending = pending.filter(attempt => attempt.second > last);
            rememberPending();
            if (result.changed) onBalance(result.data.sandCount);
        } catch (error) {
            console.error('Ошибка автодобычи:', error);
        } finally {
            saving = false;
        }
    }

    function pause() {
        collect();
        next = null;
        void flush();
    }

    function resume() {
        if (enabled && !document.hidden && next === null) next = nowSecond() + 1;
    }

    document.addEventListener('visibilitychange', () => document.hidden ? pause() : resume());
    window.addEventListener('pagehide', pause);
    window.addEventListener('pageshow', resume);
    setInterval(() => {
        if (document.hidden || next === null) return;
        collect(true);
        if (pending.length >= secondsPerBatch) void flush();
    }, 1000);
    if (!document.hidden && pending.length) void flush();

    return active => {
        if (active === enabled) return;
        enabled = active;
        if (enabled) resume();
        else {
            next = null;
            pending = [];
            rememberPending();
        }
    };
}

import { updateGameSave } from '../game-save.js?v=veyra-powered-1';
import {
    KINGDOM_READING_MS, KINGDOM_MEETING_MS, kingdomHallStatus, startKingdomSession, settleKingdomHall
} from '../game-progress.js?v=veyra-stamina-1';
import { dismissOnBackdrop } from './dialog-dismiss.js?v=veyra-dialogs-1';

function timeLabel(milliseconds) {
    const seconds = Math.ceil(milliseconds / 1000);
    const hours = Math.floor(seconds / 3600);
    const minutes = Math.floor(seconds / 60) % 60;
    const minuteLabel = hours ? `${hours}:${String(minutes).padStart(2, '0')}` : minutes;
    return `${minuteLabel}:${String(seconds % 60).padStart(2, '0')}`;
}

export function mountKingdomHall(dialog, { getReference, getSave, onSave }) {
    const activities = [...dialog.querySelectorAll('[data-kingdom]')].map(section => ({
        section,
        kind: section.dataset.kingdom,
        button: section.querySelector('button'),
        timeline: section.querySelector('.kingdom-timeline'),
        progress: section.querySelector('progress'),
        clock: section.querySelector('.kingdom-timeline span'),
        duration: section.dataset.kingdom === 'reading' ? KINGDOM_READING_MS : KINGDOM_MEETING_MS
    }));
    const meeting = activities.find(activity => activity.kind === 'meeting');
    const hint = document.getElementById('kingdom-meeting-hint');
    const errorText = document.getElementById('kingdom-error');
    let timer;
    let busy = false;
    let retryAfter = 0;
    dismissOnBackdrop(dialog);

    function render(now) {
        const status = kingdomHallStatus(getSave(), now);
        for (const activity of activities) {
            const end = activity.kind === 'reading' ? status.readingEndsAt : status.meetingEndsAt;
            activity.button.disabled = busy || Boolean(end) || (activity.kind === 'meeting' && !status.meetingAvailable);
            activity.timeline.hidden = !end;
            if (!end) continue;
            const remaining = Math.min(activity.duration, Math.max(0, end - now));
            activity.progress.max = activity.duration;
            activity.progress.value = activity.duration - remaining;
            activity.clock.textContent = timeLabel(remaining);
        }
        hint.textContent = status.meetingEndsAt || status.meetingAvailable ? ''
            : status.meetingDay ? 'Сегодняшнее собрание уже посещено.' : 'Собрания проходят по четвергам и субботам.';
        hint.hidden = !hint.textContent;
        meeting.section.tabIndex = hint.hidden ? -1 : 0;
    }

    async function saveActivity(edit) {
        const reference = getReference();
        if (!dialog.open || busy || !reference) return;
        busy = true;
        errorText.textContent = '';
        render(Date.now());
        try {
            const result = await updateGameSave(reference, edit);
            onSave(result.data);
        } catch (error) {
            console.error('Ошибка сохранения Зала Царства:', error);
            errorText.textContent = 'Не удалось сохранить посещение.';
            retryAfter = Date.now() + 5000;
        } finally {
            busy = false;
            if (dialog.open) render(Date.now());
        }
    }

    function tick() {
        if (!dialog.open) return;
        const now = Date.now();
        render(now);
        if (!busy && now >= retryAfter && settleKingdomHall(getSave(), now)) {
            void saveActivity(settleKingdomHall);
        }
    }

    for (const activity of activities) {
        activity.button.addEventListener('click', () =>
            void saveActivity((data, now) => startKingdomSession(data, now, activity.kind))
        );
    }
    dialog.addEventListener('close', () => clearInterval(timer));

    return () => {
        if (dialog.open || !getReference()) return;
        dialog.showModal();
        void saveActivity(settleKingdomHall);
        clearInterval(timer);
        timer = setInterval(tick, 1000);
    };
}

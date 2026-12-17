import { activePlayer, readGameSave, showLoadError, updateGameSave } from './game-save.js?v=home-tree-2';
import { pendingGateMinigame, recordMinigameScore } from './game-progress.js?v=gate-cards-6';

export async function connectMinigame(kind, start) {
    const result = document.getElementById('mg-result');
    const message = document.getElementById('mg-save-message');
    const retry = document.getElementById('mg-save-retry');
    const loading = document.getElementById('mg-loading');
    const returnToGate = (completed = false) => window.location.replace(completed ? 'gate.html#minigame-complete' : 'gate.html');
    const eventId = new URLSearchParams(window.location.search).get('event');
    if (!eventId) {
        returnToGate();
        return;
    }

    try {
        const player = await activePlayer();
        if (!player) return;
        const data = await readGameSave(player.reference);
        if (!data) return;
        const event = pendingGateMinigame(data);
        if (event?.id !== eventId || event.minigame !== kind) {
            returnToGate();
            return;
        }

        const scoreKey = 'goom:minigame:' + player.user.uid + ':' + eventId;
        const savedScore = sessionStorage.getItem(scoreKey);
        loading.hidden = true;
        async function saveScore(score) {
            retry.hidden = true;
            message.textContent = 'Сохраняем результат…';
            try {
                await updateGameSave(player.reference, current => recordMinigameScore(current, eventId, kind, score));
                sessionStorage.removeItem(scoreKey);
                document.getElementById('clouds').classList.remove('open');
                returnToGate(true);
            } catch (error) {
                console.error('Ошибка сохранения мини-игры:', error);
                message.textContent = 'Результат не сохранился. Попробуйте ещё раз.';
                retry.hidden = false;
                retry.onclick = () => saveScore(score);
                retry.focus({ preventScroll: true });
            }
        }

        function finish(score) {
            result.classList.add('show');
            result.focus({ preventScroll: true });
            document.getElementById('mg-final-score').textContent = 'Заработано: ' + score + ' XP';
            sessionStorage.setItem(scoreKey, String(score));
        }

        if (savedScore !== null) {
            const score = Number(savedScore);
            finish(score);
            await saveScore(score);
            return;
        }
        start(score => {
            finish(score);
            setTimeout(() => saveScore(score), 5000);
        });
    } catch (error) {
        console.error('Ошибка загрузки мини-игры:', error);
        showLoadError(loading, () => connectMinigame(kind, start));
    }
}

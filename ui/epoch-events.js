import { epochLevelRewards, nonNegativeInteger } from '../game-progress.js?v=veyra-level-rewards-1';
import { dismissOnBackdrop } from './dialog-dismiss.js?v=veyra-dialogs-1';

const sandFormat = new Intl.NumberFormat('ru');

export function mountEpochEvents(button, dialog, { getSave, canOpen, claim }) {
    const list = dialog.querySelector('.epoch-event-list');
    const scrollport = dialog.querySelector('.epoch-event-scrollport');
    const heading = dialog.querySelector('h2');
    const errorText = dialog.querySelector('.epoch-event-error');
    const indicator = button.querySelector('.notification-dot');
    let claiming = false;
    let displayedLevel;
    dismissOnBackdrop(dialog);

    function render() {
        const save = getSave();
        const rewards = epochLevelRewards(save);
        const available = rewards.some(reward => reward.available);
        indicator.hidden = !available;
        button.setAttribute('aria-label', available ? 'Награды за уровень, доступна награда' : 'Награды за уровень');
        if (!dialog.open) return;

        const currentLevel = Math.max(1, Math.min(rewards.length, nonNegativeInteger(save.epochLevel)));
        const previousScroll = scrollport.scrollTop;
        list.replaceChildren(...rewards.map(reward => {
            const item = document.createElement('li');
            item.className = 'epoch-event-row';
            item.classList.toggle('is-claimed', reward.claimed);
            const card = document.createElement('button');
            const level = `Уровень ${reward.level}`;
            card.type = 'button';
            card.className = 'ui-button ui-resource-action epoch-event-amount';
            card.dataset.rewardLevel = reward.level;
            card.disabled = claiming || !reward.available;
            const status = reward.claimed ? 'Получено' : reward.available ? 'Забрать' : `Откроется на уровне ${reward.level}`;
            card.setAttribute('aria-label', `${level}, ${reward.sand} песчинок, ${status.toLowerCase()}`);
            card.title = status;

            const label = document.createElement('strong');
            label.textContent = level;
            const symbol = document.createElement('span');
            symbol.className = 'ui-icon';
            symbol.setAttribute('aria-hidden', 'true');
            symbol.textContent = 'hourglass_full';
            card.append(symbol, sandFormat.format(reward.sand));
            item.append(label, card);
            return item;
        }));
        const row = list.children[currentLevel - 1];
        list.style.paddingBottom = '0';
        const scrollSpace = Math.max(0, scrollport.clientHeight - (list.offsetHeight - row.offsetTop));
        list.style.paddingBottom = `${scrollSpace}px`;
        scrollport.scrollTop = currentLevel === displayedLevel ? previousScroll : row.offsetTop;
        displayedLevel = currentLevel;
    }

    button.addEventListener('click', () => {
        if (!canOpen() || dialog.open) return;
        errorText.textContent = '';
        displayedLevel = undefined;
        dialog.showModal();
        render();
    });

    list.addEventListener('click', async event => {
        const card = event.target.closest('button[data-reward-level]');
        if (!card || card.disabled || !dialog.open || claiming) return;
        const level = Number(card.dataset.rewardLevel);
        claiming = true;
        errorText.textContent = '';
        list.querySelectorAll('button:enabled').forEach(button => { button.disabled = true; });
        try {
            await claim(level);
        } catch (error) {
            console.error('Ошибка сохранения награды за уровень:', error);
            errorText.textContent = 'Не удалось сохранить награду. Попробуй ещё раз.';
        } finally {
            claiming = false;
            render();
            if (dialog.open) {
                const available = [...list.querySelectorAll('button:enabled')];
                const next = available.find(button => Number(button.dataset.rewardLevel) >= level) || available.at(-1);
                (next || heading).focus({ preventScroll: true });
            }
        }
    });

    return render;
}

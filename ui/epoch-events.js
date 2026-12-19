import { epochLevelRewards } from '../game-progress.js?v=veyra-level-rewards-1';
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

    function render(resetPosition = false) {
        const rewards = epochLevelRewards(getSave());
        const available = rewards.find(reward => reward.available);
        indicator.hidden = !available;
        button.setAttribute('aria-label', available ? 'Награды за уровень, доступна награда' : 'Награды за уровень');
        if (!dialog.open) return;

        const topLevel = (available || rewards.find(reward => !reward.claimed) || rewards.at(-1)).level;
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
        const row = list.children[topLevel - 1];
        list.style.paddingBottom = '0';
        const scrollSpace = Math.max(0, scrollport.clientHeight - (list.offsetHeight - row.offsetTop));
        list.style.paddingBottom = `${scrollSpace}px`;
        scrollport.scrollTop = resetPosition || topLevel !== displayedLevel ? row.offsetTop : previousScroll;
        displayedLevel = topLevel;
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
        let claimed = false;
        try {
            await claim(level);
            claimed = true;
        } catch (error) {
            console.error('Ошибка сохранения награды за уровень:', error);
            errorText.textContent = 'Не удалось сохранить награду. Попробуй ещё раз.';
        } finally {
            claiming = false;
            render(claimed);
            if (dialog.open) {
                const next = list.querySelector('button:enabled');
                (next || heading).focus({ preventScroll: true });
            }
        }
    });

    return render;
}

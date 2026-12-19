import { epochLevelRewards } from '../game-progress.js?v=veyra-profile-1';
import { dismissOnBackdrop } from './dialog-dismiss.js?v=veyra-dialogs-1';

const sandFormat = new Intl.NumberFormat('ru');

export function mountEpochEvents(button, dialog, { getSave, canOpen, claim }) {
    const list = dialog.querySelector('.epoch-event-list');
    const scrollport = dialog.querySelector('.epoch-event-scrollport');
    const thumb = dialog.querySelector('.epoch-event-thumb');
    const heading = dialog.querySelector('h2');
    const errorText = dialog.querySelector('.epoch-event-error');
    const indicator = button.querySelector('.notification-dot');
    let claiming = false;
    dismissOnBackdrop(dialog);

    function renderScrollThumb() {
        const { clientHeight, scrollHeight, scrollTop } = scrollport;
        const scrollRange = scrollHeight - clientHeight;
        thumb.hidden = !clientHeight || scrollRange <= 0;
        if (thumb.hidden) return;
        const height = Math.max(16, clientHeight ** 2 / scrollHeight);
        thumb.style.height = `${height}px`;
        thumb.style.transform = `translateY(${scrollTop / scrollRange * (clientHeight - height)}px)`;
    }

    scrollport.addEventListener('scroll', renderScrollThumb, { passive: true });
    new ResizeObserver(renderScrollThumb).observe(scrollport);

    function render() {
        const rewards = epochLevelRewards(getSave());
        const available = rewards.some(reward => reward.available);
        indicator.hidden = !available;
        button.setAttribute('aria-label', available ? 'Награды за уровень, доступна награда' : 'Награды за уровень');
        if (!dialog.open) return;

        list.replaceChildren(...rewards.map(reward => {
            const item = document.createElement('li');
            const card = document.createElement('button');
            const levels = reward.firstLevel === reward.lastLevel ? String(reward.lastLevel)
                : `${reward.firstLevel}–${reward.lastLevel}`;
            card.type = 'button';
            card.className = 'ui-button ui-resource-action epoch-event-card';
            card.dataset.rewardLevel = reward.lastLevel;
            card.classList.toggle('is-claimed', reward.claimed);
            card.disabled = claiming || !reward.available;
            const status = reward.claimed ? 'получено' : reward.available ? 'забрать' : `откроется на уровне ${reward.lastLevel}`;
            card.setAttribute('aria-label', `Уровни ${levels}, ${reward.sand} песчинок, ${status}`);
            card.title = status;

            const label = document.createElement('strong');
            label.textContent = levels;
            const amount = document.createElement('span');
            amount.className = 'epoch-event-amount';
            const symbol = document.createElement('span');
            symbol.className = 'ui-icon';
            symbol.setAttribute('aria-hidden', 'true');
            symbol.textContent = 'hourglass_full';
            amount.append(symbol, sandFormat.format(reward.sand));
            card.append(label, amount);
            item.append(card);
            return item;
        }));
        renderScrollThumb();
    }

    button.addEventListener('click', () => {
        if (!canOpen() || dialog.open) return;
        errorText.textContent = '';
        dialog.showModal();
        render();
    });

    list.addEventListener('click', async event => {
        const card = event.target.closest('button[data-reward-level]');
        if (!card || card.disabled || !dialog.open || claiming) return;
        claiming = true;
        errorText.textContent = '';
        list.querySelectorAll('button:enabled').forEach(button => { button.disabled = true; });
        try {
            await claim(Number(card.dataset.rewardLevel));
        } catch (error) {
            console.error('Ошибка сохранения награды за уровень:', error);
            errorText.textContent = 'Не удалось сохранить награду. Попробуй ещё раз.';
        } finally {
            claiming = false;
            render();
            if (dialog.open) (list.querySelector('button:enabled') || heading).focus({ preventScroll: true });
        }
    });

    return render;
}

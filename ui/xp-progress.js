import { XP_MILESTONE_PERCENTAGES, XP_MILESTONE_SAND, reachedXpMilestone } from '../game-progress.js?v=milestones-3';

const progress = document.getElementById('progress-bar-container');
const track = progress.querySelector('.ui-xp-track');
const fill = document.getElementById('progress-fill');
const label = document.getElementById('xp-text');

const markers = XP_MILESTONE_PERCENTAGES.map(percentage => {
    const point = document.createElement('span');
    point.className = 'ui-xp-milestone';
    point.style.insetInlineStart = percentage + '%';
    point.title = percentage + '%: +' + XP_MILESTONE_SAND + ' песчинок';
    track.append(point);
    return { point, percentage };
});

progress.setAttribute('aria-label',
    'Опыт эпохи. Отметки ' + XP_MILESTONE_PERCENTAGES.join(' и ') + '% дают по ' + XP_MILESTONE_SAND + ' песчинок');

export function renderXpProgress({ currentXP, targetXP }) {
    const visibleXP = Math.min(currentXP, targetXP);
    progress.setAttribute('aria-valuenow', visibleXP);
    progress.setAttribute('aria-valuemax', targetXP);
    label.textContent = currentXP + ' / ' + targetXP + ' XP';
    fill.style.width = (visibleXP / targetXP) * 100 + '%';
    for (const { point, percentage } of markers) {
        point.classList.toggle('is-reached', reachedXpMilestone(currentXP, targetXP, percentage));
    }
}

export const DEFAULT_AVATAR = 'boy1.png';
const avatars = new Set([
    'boy1.png', 'boy2.png', 'boy3.png', 'boy4.png',
    'girl1.png', 'girl2.png', 'girl3.png', 'girl4.png'
]);

export function avatarImage(value) {
    return avatars.has(value) ? value : DEFAULT_AVATAR;
}

export function nonNegativeInteger(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

export function normalizeSave(data) {
    const epochLevel = Math.max(1, nonNegativeInteger(data.epochLevel));
    return {
        ...data,
        avatar: avatarImage(data.avatar),
        epochLevel,
        sandCount: nonNegativeInteger(data.sandCount),
        currentXP: nonNegativeInteger(data.currentXP),
        targetXP: nonNegativeInteger(data.targetXP) || 50 * epochLevel,
        gardenWaterUsed: nonNegativeInteger(data.gardenWaterUsed),
        loginStreak: nonNegativeInteger(data.loginStreak),
        pendingPoints: nonNegativeInteger(data.pendingPoints),
        eventCollection: Array.isArray(data.eventCollection) ? data.eventCollection : []
    };
}

export function waterGarden(data, now) {
    if (data.gardenWaterUsed >= data.epochLevel) return null;
    const gardenWaterUsed = data.gardenWaterUsed + 1;
    const patch = { gardenWaterUsed };
    if (gardenWaterUsed === 7 && !data.lastHarvestTime) patch.lastHarvestTime = now;
    return patch;
}

export function harvestRate(data) {
    return 60 * Math.floor(data.gardenWaterUsed / 7);
}

export function collectHarvest(data, now) {
    const rate = harvestRate(data);
    if (!rate || !data.lastHarvestTime) return null;
    const period = 86400000 / rate;
    const accumulated = Math.floor((now - data.lastHarvestTime) / period);
    if (accumulated <= 0) return null;
    return {
        sandCount: data.sandCount + accumulated,
        lastHarvestTime: data.lastHarvestTime + accumulated * period
    };
}

export function eventMinigame({ rarity, desc, minigame }) {
    if (minigame === 'tower' || minigame === 'crown' || minigame === null) return minigame;
    if (rarity !== 'epic') return null;
    const description = String(desc || '').toLowerCase();
    if (description.includes('строительств')) return 'tower';
    return description.includes('воцарени') || description.includes('цар') ? 'crown' : null;
}

export function commitSpin(data, event, points, bonus, cost) {
    if (data.pendingPoints > 0) throw new Error('Сначала завершите текущее событие.');
    if (data.sandCount < cost) throw new Error('Недостаточно песчинок времени.');
    return {
        sandCount: data.sandCount - cost + bonus,
        pendingEventObj: event,
        pendingPoints: points
    };
}

export function recordMinigameScore(data, id, kind, score) {
    const event = data.pendingEventObj;
    if (event?.id !== id || event.minigame !== kind || data.pendingPoints <= 0) return null;
    if (event.minigameCompleted) return null;
    return {
        pendingEventObj: { ...event, minigameCompleted: true },
        pendingPoints: data.pendingPoints + nonNegativeInteger(score)
    };
}

export function claimEvent(data, id) {
    const event = data.pendingEventObj;
    if (event?.id !== id || data.pendingPoints <= 0) return null;
    if (event.minigame && !event.minigameCompleted) return null;

    let { epochLevel, targetXP, sandCount } = data;
    let currentXP = data.currentXP + data.pendingPoints;
    while (currentXP >= targetXP) {
        currentXP -= targetXP;
        epochLevel += 1;
        targetXP = 50 * epochLevel;
        sandCount += 50;
    }

    const patch = {
        currentXP, epochLevel, targetXP, sandCount, pendingPoints: 0, pendingEventObj: null
    };
    if (event.rarity === 'rare' && !data.eventCollection.some(card => String(card?.id) === event.cardId)) {
        patch.eventCollection = [...data.eventCollection, {
            id: event.cardId,
            year: Number(event.cardId),
            title: event.title,
            description: event.desc,
            image: event.img,
            rarity: 'rare'
        }];
        patch.lastCollectedCard = event.cardId;
    }
    return patch;
}

export const DEFAULT_AVATAR = 'boy1.png';
export const GATE_SPIN_COST = 15;
const GATE_SPIN_COUNTS = Object.freeze([1, 2, 3, 4, 5, 10, 20]);
export const XP_MILESTONE_PERCENTAGES = Object.freeze([50, 90]);
export const XP_MILESTONE_SAND = 25;
export const HOME_TREE_MAX_LEVEL = 19;
export const BALLOON_UNLOCK_EPOCH = 5;
export const BALLOON_SEARCH_COST = 250;
export const MAX_DAILY_MINE_SWINGS = 1200;
export const MINE_SWING_INTERVAL = 1000;
const MINE_SWING_STEP = 70;
const AUTO_MINE_LEVEL = 8;
const AUTO_MINE_SAND = 3;
const LEGACY_KINGDOM_READING_MS = 45 * 60 * 1000;
export const KINGDOM_READING_MS = 10 * 60 * 1000;
export const KINGDOM_MEETING_MS = 105 * 60 * 1000;
const MAX_EXPLORATION_LEVEL = 10;
const MAX_EPOCH_REWARD_LEVEL = 200;
export const STARTER_SAND = 150;
const CHARACTER_BONUS_RELEASE = Date.parse('2026-12-19T16:14:54Z');
const epochRewards = Array.from({ length: MAX_EPOCH_REWARD_LEVEL }, (_, index) => {
    const level = index + 1;
    return { level, sand: Math.max(50, Math.floor(level / 10) * 100) };
});
const HOME_TREE_REPLANT_LEVEL = 10;
const HOME_TREE_SAND_PER_LEVEL = 10;
const HOME_TREE_UPGRADE_PER_LEVEL = 100;
const HOUR_MS = 60 * 60 * 1000;
const kingdomCalendar = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Europe/Berlin', year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short'
});
export const AVATAR_IMAGES = Object.freeze([
    'boy1.png', 'boy2.png', 'boy3.png', 'boy4.png',
    'girl1.png', 'girl2.png', 'girl3.png', 'girl4.png'
]);

const characterBonuses = [
    { label: '+100 песчинок', progress: { sandCount: 100 } },
    { label: 'Кирка 2-го уровня', progress: { miningLevel: 2 } },
    { label: 'Дерево 2-го уровня', progress: { homeTree: { level: 2 } } },
    { label: 'Без стартового бонуса', progress: {} }
];

export function avatarImage(value) {
    return AVATAR_IMAGES.includes(value) ? value : DEFAULT_AVATAR;
}

export function newPlayerSave(avatar) {
    return {
        avatar: avatarImage(avatar),
        sandCount: STARTER_SAND,
        epochLevel: 1,
        currentXP: 0,
        targetXP: 50,
        miningLevel: 1,
        loginStreak: 0,
        lastClaimDate: null,
        gardenWaterUsed: 0,
        lastHarvestTime: null
    };
}

export function characterStarterBonus(avatar) {
    const index = AVATAR_IMAGES.indexOf(avatar);
    return index < 0 ? null : characterBonuses[index % characterBonuses.length].label;
}

export function createCharacterSave(avatar, name) {
    const index = AVATAR_IMAGES.indexOf(avatar);
    const userName = String(name ?? '').trim().slice(0, 15);
    if (index < 0 || !userName) return null;
    const { progress } = characterBonuses[index % characterBonuses.length];
    return {
        ...newPlayerSave(avatar),
        ...structuredClone(progress),
        sandCount: STARTER_SAND + (progress.sandCount ?? 0),
        starterSandGranted: true,
        userName,
        userNameChosen: true
    };
}

export function restoreMissingStarterSand(data, accountCreatedAt) {
    const avatar = AVATAR_IMAGES.indexOf(data.avatar);
    if (avatar < 0 || data.starterSandGranted === true || data.userNameChosen !== true) return null;
    const { progress } = characterBonuses[avatar % characterBonuses.length];
    const untouchedStart = data.epochLevel === 1 && data.currentXP === 0 &&
        data.sandCount === (progress.sandCount ?? 0) && data.miningLevel === (progress.miningLevel ?? 1) &&
        (data.homeTree?.level ?? 1) === (progress.homeTree?.level ?? 1) &&
        !data.pendingPoints && !data.loginStreak && !data.gardenWaterUsed && !data.mineLastSwingAt &&
        !data.claimedEpochRewards?.length;
    if (!untouchedStart && !(Date.parse(accountCreatedAt) >= CHARACTER_BONUS_RELEASE)) return null;
    return { sandCount: data.sandCount + STARTER_SAND, starterSandGranted: true };
}

export function playerNameChoices(data) {
    const name = String(data.userName || '').trim();
    return {
        name: data.userNameChosen !== true && (!name || /^Игрок_[0-9]{4}$/.test(name)),
        city: !String(data.cityName || '').trim()
    };
}

export function choosePlayerNames(data, { userName, cityName }) {
    const editable = playerNameChoices(data);
    const name = String(userName ?? '').trim().slice(0, 15);
    const city = String(cityName ?? '').trim().slice(0, 24);
    const patch = {};
    if (editable.name && name) Object.assign(patch, { userName: name, userNameChosen: true });
    if (editable.city && city) patch.cityName = city;
    return Object.keys(patch).length ? patch : null;
}

export function nonNegativeInteger(value) {
    const number = Number(value);
    return Number.isSafeInteger(number) && number >= 0 ? number : 0;
}

export function mapExploration(epoch) {
    const level = Math.min(MAX_EXPLORATION_LEVEL, Math.floor(nonNegativeInteger(epoch) / BALLOON_UNLOCK_EPOCH));
    return { level, radiusX: 352 + level * 63, radiusY: 210 + level * 45 };
}

function pickaxeLevel(data) {
    return Math.max(1, Math.min(10, nonNegativeInteger(data.miningLevel)));
}

export function miningStatus(data) {
    const level = pickaxeLevel(data);
    return {
        level,
        hitPercent: Math.round(85 + (level - 1) * 15 / 9),
        doubleHitPercent: level * 5,
        automaticSand: level >= AUTO_MINE_LEVEL ? AUTO_MINE_SAND : 0,
        swingInterval: MINE_SWING_INTERVAL - (level < AUTO_MINE_LEVEL ? (level - 1) * MINE_SWING_STEP : 0),
        nextCost: level < 10 ? 450 * 2 ** level : null
    };
}

function winsMineRoll(roll, percent) {
    return Number.isFinite(roll) && roll >= 0 && roll < percent / 100;
}

export function mineReward(data, roll, doubleRoll = 1) {
    const { hitPercent, doubleHitPercent } = miningStatus(data);
    if (!winsMineRoll(roll, hitPercent)) return 0;
    return winsMineRoll(doubleRoll, doubleHitPercent) ? 2 : 1;
}

export function mineSand(data, roll, doubleRoll) {
    const reward = mineReward(data, roll, doubleRoll);
    return reward ? { sandCount: nonNegativeInteger(data.sandCount) + reward } : null;
}

export function claimOnlineMineIncome(data, now, attempts) {
    const { hitPercent, automaticSand } = miningStatus(data);
    if (!automaticSand) return null;
    let through = nonNegativeInteger(data.mineIncomeThrough);
    const currentSecond = Math.floor(now / 1000);
    let earned = 0;
    for (const { second, roll } of attempts) {
        if (!Number.isSafeInteger(second) || second <= through || second > currentSecond) continue;
        if (winsMineRoll(roll, hitPercent)) earned += automaticSand;
        through = second;
    }
    if (through === nonNegativeInteger(data.mineIncomeThrough)) return null;
    return { mineIncomeThrough: through, sandCount: nonNegativeInteger(data.sandCount) + earned };
}

function kingdomDay(now) {
    const parts = Object.fromEntries(kingdomCalendar.formatToParts(now).map(({ type, value }) => [type, value]));
    return { day: `${parts.year}-${parts.month}-${parts.day}`, weekday: parts.weekday };
}

function kingdomReadingEnd(data) {
    const end = nonNegativeInteger(data.kingdomReadingEndsAt);
    if (!end || data.kingdomReadingDuration === KINGDOM_READING_MS) return end;
    return Math.max(1, end - (LEGACY_KINGDOM_READING_MS - KINGDOM_READING_MS));
}

export function miningEnergy(data, now) {
    const { day } = kingdomDay(now);
    const used = data.mineDay === day ? nonNegativeInteger(data.mineSwingsToday) : 0;
    const readingEnd = kingdomReadingEnd(data);
    const recovered = readingEnd > 0 && readingEnd <= now;
    const fatigue = recovered ? 0 : Math.min(MAX_DAILY_MINE_SWINGS, nonNegativeInteger(data.mineFatigue));
    const { swingInterval } = miningStatus(data);
    return {
        day, used, fatigue,
        energy: MAX_DAILY_MINE_SWINGS - fatigue,
        dailyRemaining: Math.max(0, MAX_DAILY_MINE_SWINGS - used),
        swingInterval,
        cooldown: Math.max(0, nonNegativeInteger(data.mineLastSwingAt) + swingInterval - now)
    };
}

export function settleKingdomHall(data, now) {
    const patch = {};
    const readingEnd = kingdomReadingEnd(data);
    if (readingEnd > 0 && readingEnd <= now) {
        patch.kingdomReadingEndsAt = null;
        patch.kingdomReadingDuration = null;
        patch.mineFatigue = 0;
    }
    if (data.kingdomMeetingEndsAt > 0 && data.kingdomMeetingEndsAt <= now) {
        patch.kingdomMeetingEndsAt = null;
        patch.kingdomMeetingsAttended = nonNegativeInteger(data.kingdomMeetingsAttended) + 1;
    }
    return Object.keys(patch).length ? patch : null;
}

export function kingdomHallStatus(data, now) {
    const { day, weekday } = kingdomDay(now);
    const meetingDay = weekday === 'Thu' || weekday === 'Sat';
    const readingEndsAt = kingdomReadingEnd(data);
    const meetingEndsAt = nonNegativeInteger(data.kingdomMeetingEndsAt);
    return {
        day, meetingDay, readingEndsAt, meetingEndsAt,
        meetingAvailable: meetingDay && !meetingEndsAt && data.kingdomMeetingDay !== day
    };
}

export function startKingdomSession(data, now, kind) {
    const settled = settleKingdomHall(data, now);
    const current = settled ? { ...data, ...settled } : data;
    const status = kingdomHallStatus(current, now);
    if (kind === 'reading' && !status.readingEndsAt) {
        return { ...settled, kingdomReadingEndsAt: now + KINGDOM_READING_MS, kingdomReadingDuration: KINGDOM_READING_MS };
    }
    if (kind === 'meeting' && status.meetingAvailable) {
        return { ...settled, kingdomMeetingEndsAt: now + KINGDOM_MEETING_MS, kingdomMeetingDay: status.day };
    }
    return settled;
}

export function mineSwing(data, now, roll, doubleRoll) {
    if (miningStatus(data).automaticSand) return null;
    const state = miningEnergy(data, now);
    if (state.cooldown || !state.energy || !state.dailyRemaining) return null;
    return {
        ...settleKingdomHall(data, now),
        mineDay: state.day,
        mineSwingsToday: state.used + 1,
        mineFatigue: state.fatigue + 1,
        mineLastSwingAt: now,
        ...mineSand(data, roll, doubleRoll)
    };
}

export function upgradePickaxe(data, expectedLevel, { free = false } = {}) {
    const { level, nextCost } = miningStatus(data);
    if (level !== expectedLevel || nextCost === null || (!free && data.sandCount < nextCost)) return null;
    return {
        miningLevel: level + 1,
        ...(free ? {} : { sandCount: data.sandCount - nextCost })
    };
}

export function resetMineProgress() {
    return { miningLevel: 1, mineLastSwingAt: 0, mineFatigue: 0, mineSwingsToday: 0, mineDay: null };
}

function isPlayerId(id) {
    return typeof id === 'string' && id.length > 0 && id.length <= 128 && !id.includes('/');
}

export function normalizeSave(data) {
    const epochLevel = Math.max(1, nonNegativeInteger(data.epochLevel));
    const eventCollection = Array.isArray(data.eventCollection) ? data.eventCollection : [];
    const discoveredPlayerIds = Array.isArray(data.discoveredPlayerIds)
        ? [...new Set(data.discoveredPlayerIds.filter(isPlayerId))] : [];
    const commonEventYears = Array.isArray(data.commonEventYears)
        ? [...new Set(data.commonEventYears.filter(isCommonEventYear))] : [];
    const cardIds = new Set([...eventCollection.map(card => String(card?.id)), ...commonEventYears.map(commonCardId)]);
    const unread = Array.isArray(data.unreadEventCardIds) ? data.unreadEventCardIds : [];
    const unreadEventCardIds = [...new Set([...unread, data.lastCollectedCard]
        .filter(id => id != null)
        .map(String)
        .filter(id => cardIds.has(id)))];
    return {
        ...data,
        avatar: avatarImage(data.avatar),
        epochLevel,
        miningLevel: pickaxeLevel(data),
        sandCount: nonNegativeInteger(data.sandCount),
        currentXP: nonNegativeInteger(data.currentXP),
        targetXP: nonNegativeInteger(data.targetXP) || 50 * epochLevel,
        gardenWaterUsed: nonNegativeInteger(data.gardenWaterUsed),
        loginStreak: nonNegativeInteger(data.loginStreak),
        pendingPoints: nonNegativeInteger(data.pendingPoints),
        eventCollection,
        discoveredPlayerIds,
        peopleSearchUnlocked: data.peopleSearchUnlocked === true || discoveredPlayerIds.length > 0,
        commonEventYears,
        unreadEventCardIds
    };
}

export function unlockPeopleSearch(data, { free = false } = {}) {
    if (!data.homeSlotId || !mapExploration(data.epochLevel).level || data.peopleSearchUnlocked ||
        (!free && data.sandCount < BALLOON_SEARCH_COST)) return null;
    return {
        peopleSearchUnlocked: true,
        ...(free ? {} : { sandCount: data.sandCount - BALLOON_SEARCH_COST })
    };
}

export function epochLevelRewards(data) {
    const level = Math.max(1, nonNegativeInteger(data.epochLevel));
    const claimed = new Set(Array.isArray(data.claimedEpochRewards) ? data.claimedEpochRewards : []);
    // The old ranges stored their final level as the claim key.
    return epochRewards.map(reward => ({
        ...reward,
        claimed: claimed.has(reward.level),
        available: level >= reward.level && !claimed.has(reward.level)
    }));
}

export function claimEpochReward(data, level) {
    const rewards = epochLevelRewards(data);
    const reward = rewards.find(item => item.level === level && item.available);
    if (!reward) return null;
    return {
        sandCount: nonNegativeInteger(data.sandCount) + reward.sand,
        claimedEpochRewards: rewards.filter(item => item.claimed || item === reward).map(item => item.level)
    };
}

// Let the previous map version show its selected house during the rollout.
export function discoverMapPlayer(data, id, options) {
    if (!isPlayerId(id)) return null;
    const patch = unlockPeopleSearch(data, options);
    return patch ? { ...patch, discoveredPlayerIds: [id] } : null;
}

export const commonCardId = year => `common:${year}`;

function isCommonEventYear(year) {
    return Number.isSafeInteger(year) && year >= -4026 && year <= 2026 && year !== 0;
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

export function homeTreeStatus(data) {
    if (!nonNegativeInteger(data.homeSlotId)) return { level: 0, income: 0, nextIncome: 0, upgradeCost: 0 };
    const level = Math.min(HOME_TREE_MAX_LEVEL, nonNegativeInteger(data.homeTree?.level) || 1);
    const canReplant = canPlantNextHomeTree(data);
    const canAdvance = level < HOME_TREE_MAX_LEVEL;
    return {
        level,
        income: level * HOME_TREE_SAND_PER_LEVEL,
        nextIncome: canAdvance ? (canReplant ? level : level + 1) * HOME_TREE_SAND_PER_LEVEL : 0,
        upgradeCost: canAdvance && !canReplant ? level * HOME_TREE_UPGRADE_PER_LEVEL : 0
    };
}

export function homeTreeStage(level, replanted = false) {
    if (level > HOME_TREE_REPLANT_LEVEL) return `${level - HOME_TREE_REPLANT_LEVEL + 1}b`;
    return level === HOME_TREE_REPLANT_LEVEL && replanted ? '1b' : String(level);
}

export function canPlantNextHomeTree(data) {
    return nonNegativeInteger(data.homeSlotId) > 0 &&
        nonNegativeInteger(data.homeTree?.level) === HOME_TREE_REPLANT_LEVEL && data.homeTree.replanted !== true;
}

export function plantNextHomeTree(data, now) {
    if (!canPlantNextHomeTree(data)) return null;
    const level = HOME_TREE_REPLANT_LEVEL;
    return {
        homeTree: {
            level,
            replanted: true,
            paidThrough: nonNegativeInteger(data.homeTree.paidThrough) || now,
            payoutLevel: Math.min(level, nonNegativeInteger(data.homeTree.payoutLevel) || level)
        }
    };
}

export function settleHomeTree(data, now) {
    const { level, income } = homeTreeStatus(data);
    if (!level) return null;
    const paidThrough = nonNegativeInteger(data.homeTree?.paidThrough);
    const tree = { ...data.homeTree, level };
    if (!paidThrough) return { homeTree: { ...tree, paidThrough: now, payoutLevel: level } };

    const hours = Math.floor((now - paidThrough) / HOUR_MS);
    if (hours < 1) return null;
    const payoutLevel = Math.min(level, nonNegativeInteger(data.homeTree.payoutLevel) || level);
    return {
        sandCount: data.sandCount + payoutLevel * HOME_TREE_SAND_PER_LEVEL + (hours - 1) * income,
        homeTree: { ...tree, paidThrough: paidThrough + hours * HOUR_MS, payoutLevel: level }
    };
}

export function upgradeHomeTree(data, expectedLevel, now, { free = false } = {}) {
    const { level, upgradeCost } = homeTreeStatus(data);
    if (level !== expectedLevel || !upgradeCost || (!free && data.sandCount < upgradeCost)) return null;
    const paidThrough = nonNegativeInteger(data.homeTree?.paidThrough) || now;
    const payoutLevel = paidThrough < now
        ? Math.min(level, nonNegativeInteger(data.homeTree?.payoutLevel) || level)
        : level + 1;
    return {
        ...(free ? {} : { sandCount: data.sandCount - upgradeCost }),
        homeTree: { level: level + 1, paidThrough, payoutLevel }
    };
}

export function resetPlayerLevels(data, now) {
    return {
        epochLevel: 1,
        currentXP: 0,
        targetXP: 50,
        levelIllustrationsShown: {},
        ...(data.homeSlotId ? { homeTree: { level: 1, paidThrough: now, payoutLevel: 1 } } : {})
    };
}

export function eventMinigame({ rarity, desc, minigame }) {
    if (minigame === 'tower' || minigame === 'crown' || minigame === null) return minigame;
    if (rarity !== 'epic') return null;
    const description = String(desc || '').toLowerCase();
    if (description.includes('строительств')) return 'tower';
    return description.includes('воцарени') || description.includes('цар') || description.includes('правлени') ? 'crown' : null;
}

export function gateSpinRarity(roll) {
    if (roll < 0.85) return 'common';
    if (roll < 0.95) return 'rare';
    if (roll < 0.995) return 'epic';
    return 'legendary';
}

export function availableGateSpinCounts(sandCount) {
    return GATE_SPIN_COUNTS.filter(count => count * GATE_SPIN_COST <= sandCount);
}

export function commitGateSpins(data, outcomes, { free = false } = {}) {
    if (data.pendingPoints > 0 || data.pendingGateBatch?.remaining?.length) {
        throw new Error('Сначала завершите текущие события.');
    }
    const count = outcomes.length;
    if (!GATE_SPIN_COUNTS.includes(count)) throw new Error('Такое количество вращений недоступно.');
    const cost = GATE_SPIN_COST * count;
    if (!free && data.sandCount < cost) throw new Error('Недостаточно песчинок времени.');
    const [first, ...remaining] = outcomes.map(({ event, points, bonus }) => ({
        event: { ...event, sandBonus: bonus },
        points
    }));
    const patch = {
        ...(free ? {} : { sandCount: data.sandCount - cost }),
        pendingEventObj: first.event,
        pendingPoints: first.points
    };
    if (remaining.length) patch.pendingGateBatch = { total: count, remaining };
    return patch;
}

export function advanceGateBatch(batch) {
    const [next, ...remaining] = batch?.remaining || [];
    const patch = { pendingEventObj: next?.event ?? null, pendingPoints: next?.points ?? 0 };
    if (batch) patch.pendingGateBatch = next ? { total: batch.total, remaining } : null;
    return patch;
}

export function pendingGateMinigame(data) {
    if (data.pendingPoints <= 0) return null;
    const needsPlay = event => (event?.minigame === 'tower' || event?.minigame === 'crown') && !event.minigameCompleted;
    if (needsPlay(data.pendingEventObj)) return data.pendingEventObj;
    return data.pendingGateBatch?.remaining.find(({ event }) => needsPlay(event))?.event ?? null;
}

export function recordMinigameScore(data, id, kind, score) {
    const event = pendingGateMinigame(data);
    if (!event || event.id !== id || event.minigame !== kind) return null;
    const completed = { ...event, minigameCompleted: true };
    const points = nonNegativeInteger(score);
    if (data.pendingEventObj === event) {
        return { pendingEventObj: completed, pendingPoints: data.pendingPoints + points };
    }
    const batch = data.pendingGateBatch;
    return {
        pendingGateBatch: {
            ...batch,
            remaining: batch.remaining.map(item =>
                item.event === event ? { ...item, event: completed, points: item.points + points } : item
            )
        }
    };
}

export function reachedXpMilestone(xp, targetXP, percentage) {
    return xp >= Math.ceil(targetXP * percentage / 100);
}

function milestoneSandBetween(previousXP, currentXP, targetXP) {
    const reached = XP_MILESTONE_PERCENTAGES.filter(percentage =>
        !reachedXpMilestone(previousXP, targetXP, percentage) &&
        reachedXpMilestone(currentXP, targetXP, percentage)
    );
    return reached.length * XP_MILESTONE_SAND;
}

export function awardProgress(data, points, sandBonus = 0) {
    let { epochLevel, targetXP, sandCount } = data;
    let previousXP = data.currentXP;
    let currentXP = previousXP + points;
    sandCount += nonNegativeInteger(sandBonus);
    while (currentXP >= targetXP) {
        sandCount += 50 + milestoneSandBetween(previousXP, targetXP, targetXP);
        currentXP -= targetXP;
        epochLevel += 1;
        targetXP = 50 * epochLevel;
        previousXP = 0;
    }
    sandCount += milestoneSandBetween(previousXP, currentXP, targetXP);
    return { currentXP, epochLevel, targetXP, sandCount };
}

export function claimEvent(data, id) {
    const event = data.pendingEventObj;
    if (event?.id !== id || data.pendingPoints <= 0) return null;
    if (event.minigame && !event.minigameCompleted) return null;
    const patch = {
        ...awardProgress(data, data.pendingPoints, event.sandBonus),
        ...advanceGateBatch(data.pendingGateBatch)
    };
    if (['rare', 'epic', 'legendary'].includes(event.rarity) &&
        !data.eventCollection.some(card => String(card?.id) === event.cardId)) {
        patch.eventCollection = [...data.eventCollection, {
            id: event.cardId,
            year: Number(event.cardId),
            title: event.title,
            description: event.desc,
            image: event.img,
            rarity: event.rarity
        }];
        patch.unreadEventCardIds = [...new Set([...data.unreadEventCardIds, event.cardId])];
        patch.lastCollectedCard = null;
    }
    const year = Number(event.cardId);
    if (event.rarity === 'common' && isCommonEventYear(year) && !data.commonEventYears.includes(year)) {
        patch.commonEventYears = [...data.commonEventYears, year];
        patch.unreadEventCardIds = [...new Set([...data.unreadEventCardIds, commonCardId(year)])];
        patch.lastCollectedCard = null;
    }
    return patch;
}

export function claimGateBatch(data, id) {
    if (pendingGateMinigame(data)) return null;
    const changes = claimEvent(data, id);
    if (!changes || !data.pendingGateBatch) return changes;
    while (changes.pendingPoints > 0) {
        const next = claimEvent({ ...data, ...changes }, changes.pendingEventObj.id);
        if (!next) break;
        Object.assign(changes, next);
    }
    return changes;
}

export function markEventCardsSeen(data, ids) {
    const seen = new Set(ids);
    const unreadEventCardIds = data.unreadEventCardIds.filter(id => !seen.has(id));
    if (unreadEventCardIds.length === data.unreadEventCardIds.length) return null;
    const patch = { unreadEventCardIds };
    if (seen.has(String(data.lastCollectedCard))) patch.lastCollectedCard = null;
    return patch;
}

window.DailiesUI = (function() {
    const STORAGE_KEY = "bristol_dailies_v1";

    // Built-in fallback queue if offline or before external JSON is created
    const FALLBACK_CONTENT = {
        checkin: {
            reward: { type: "stone", amount: 1 }
        },
        quiz: {
            question: "Which Bristol bridge opened in 1864 and spans the Avon Gorge?",
            options: [
                "Clifton Suspension Bridge",
                "Pero's Bridge",
                "Prince Street Bridge",
                "Bristol Bridge"
            ],
            answerIndex: 0,
            reward: { type: "stone", amount: 2 }
        },
        poll: {
            question: "What feature should we add next?",
            options: ["Treasure hunts", "Player created treasures", "Next generation collectibles", "Trooper's Hill"],
            reward: { type: "water", amount: 1 }
        },
        advert: {
            sponsor: "Local Bristol Spot",
            headline: "Show your explorer badge for 10% off coffee!",
            cta: "Claim Sponsor Bonus",
            reward: { type: "wood", amount: 1 }
        },
        challenge: {
            title: "Neighbourhood Scout",
            description: "Claim 3 mystery caches anywhere in BS today.",
            target: 3,
            reward: { type: "metal", amount: 2 }
        }
    };

    let state = loadState();
    let todayContent = FALLBACK_CONTENT;
    let pendingQuizChoice = null;
    let pendingPollChoice = null;

    function getMidnightDateKey() {
        return new Date().toLocaleDateString('en-CA', { timeZone: 'Europe/London' });
    }

    function defaultState(todayKey, streak = 0) {
        return {
            dateKey: todayKey,
            streak,
            checkedIn: false,
            checkinRewardText: "",
            quizAttempted: false,
            quizSelectedIndex: null,
            quizSolved: false,
            quizRewardText: "",
            pollVote: null,
            pollRewardText: "",
            advertClaimed: false,
            claimedByType: {},      // e.g. { stone: 2, wood: 1 }
            claimedLandmarkCount: 0,
            claimedGreeneryCount: 0,
            craftedItemsToday: [],  // list of item_keys crafted today
            challengeProgress: 0,
            challengeClaimed: false,
            challengeRewardText: ""
        };
    }


    function loadState() {
        const todayKey = getMidnightDateKey();
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                // Reset daily flags if a new midnight cycle has started
                if (parsed.dateKey !== todayKey) {
                    const isConsecutive = isYesterday(parsed.dateKey, todayKey);
                    return defaultState(todayKey, isConsecutive ? (parsed.streak || 0) : 0);
                }
                // Backwards compatibility if older save had quizSolved without quizAttempted
                if (parsed.quizSolved && typeof parsed.quizAttempted !== 'boolean') {
                    parsed.quizAttempted = true;
                }
                return parsed;
            }
        } catch (e) {
            console.warn("Dailies save reset:", e);
        }

        return defaultState(todayKey, 0);
    }

    function isYesterday(prevKey, todayKey) {
        if (!prevKey) return false;
        const prev = new Date(prevKey + "T00:00:00");
        const today = new Date(todayKey + "T00:00:00");
        const diffDays = Math.round((today - prev) / (1000 * 60 * 60 * 24));
        return diffDays === 1;
    }

    function persist() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    }

    function formatRewardBadge(reward) {
        const CM = window.CollectibleManager;
        if (!CM || !reward || !CM.styles[reward.type]) return "";
        const style = CM.styles[reward.type];
        return `+${reward.amount} ${style.icon} ${style.label}`;
    }

    function awardPlayer(reward) {
        const CM = window.CollectibleManager;
        if (!CM || !reward) return "";
        CM.grantResource(reward.type, reward.amount);

        // Refresh top resource counters immediately
        const inv = CM.getInventory();
        const elStone = document.getElementById('count-stone');
        const elWood = document.getElementById('count-wood');
        const elWater = document.getElementById('count-water');
        const elMetal = document.getElementById('count-metal');
        if (elStone) elStone.textContent = inv.stone;
        if (elWood) elWood.textContent = inv.wood;
        if (elWater) elWater.textContent = inv.water;
        if (elMetal) elMetal.textContent = inv.metal;

        return formatRewardBadge(reward);
    }

        function parseChallengeSpec(row) {
        const text = String(row.challenge_text || FALLBACK_CONTENT.challenge.description);
        const lower = text.toLowerCase();

        if (lower.includes('2 wood') && lower.includes('1 metal')) {
            return { title: "Daily Bristol Challenge", description: text, target: 3, mode: 'combo_wood2_metal1', reward: { type: "metal", amount: 1 } };
        }
        if (lower.includes('3 stone') && lower.includes('2 water')) {
            return { title: "Daily Bristol Challenge", description: text, target: 5, mode: 'combo_stone3_water2', reward: { type: "stone", amount: 1 } };
        }
        if (lower.includes('every 1st-gen')) {
            return { title: "Daily Bristol Challenge", description: text, target: 4, mode: 'all_gen1', reward: { type: "water", amount: 1 } };
        }
        if (lower.includes('steam')) {
            return { title: "Daily Bristol Challenge", description: text, target: 1, mode: 'craft_steam', reward: { type: "metal", amount: 1 } };
        }
        if (lower.includes('paper and cobble') || (lower.includes('brick') && lower.includes('plank'))) {
            return { title: "Daily Bristol Challenge", description: text, target: 2, mode: 'craft_two_specific', reward: { type: "wood", amount: 1 } };
        }
        if (lower.includes('different 2nd-gen')) {
            return { title: "Daily Bristol Challenge", description: text, target: 2, mode: 'craft_distinct_gen2', reward: { type: "stone", amount: 1 } };
        }
        if (lower.includes('3rd-gen')) {
            return { title: "Daily Bristol Challenge", description: text, target: 1, mode: 'craft_any_gen3', reward: { type: "metal", amount: 1 } };
        }
        if (lower.includes('forge') || lower.includes('craft') || lower.includes('recycle')) {
            const m = text.match(/\b(\d+)\b/);
            return { title: "Daily Bristol Challenge", description: text, target: m ? Number(m[1]) : 2, mode: 'craft_count', reward: { type: "wood", amount: 1 } };
        }
        if (lower.includes('greenery') || lower.includes('park')) {
            return { title: "Daily Bristol Challenge", description: text, target: 3, mode: 'greenery_nodes', reward: { type: "wood", amount: 1 } };
        }
        if (lower.includes('landmark')) {
            return { title: "Daily Bristol Challenge", description: text, target: 2, mode: 'landmark_nodes', reward: { type: "stone", amount: 1 } };
        }
        if (lower.includes('water')) {
            return { title: "Daily Bristol Challenge", description: text, target: 4, mode: 'water_nodes', reward: { type: "water", amount: 1 } };
        }

        const numMatch = text.match(/\b(\d+)\b/);
        return {
            title: "Daily Bristol Challenge",
            description: text,
            target: numMatch ? Number(numMatch[1]) : 3,
            mode: 'any_cache',
            reward: { type: "metal", amount: 1 }
        };
    }

    function computeChallengeProgress(spec, st) {
        const byType = st.claimedByType || {};
        const crafted = st.craftedItemsToday || [];
        const totalAny = Object.values(byType).reduce((a, b) => a + b, 0);

        switch (spec.mode) {
            case 'combo_wood2_metal1':
                return Math.min(2, byType.wood || 0) + Math.min(1, byType.metal || 0);
            case 'combo_stone3_water2':
                return Math.min(3, byType.stone || 0) + Math.min(2, byType.water || 0);
            case 'all_gen1':
                return ['stone', 'wood', 'water', 'metal'].filter(k => (byType[k] || 0) >= 1).length;
            case 'craft_steam':
                return crafted.includes('steam') ? 1 : 0;
            case 'craft_two_specific':
                return (crafted.includes('paper') ? 1 : 0) + (crafted.includes('cobble') ? 1 : 0);
            case 'craft_distinct_gen2': {
                const distinctGen2 = new Set(crafted.filter(k => window.CollectibleManager?.getDefinition?.(k)?.generation === 2));
                return Math.min(2, distinctGen2.size);
            }
            case 'craft_any_gen3':
                return crafted.some(k => window.CollectibleManager?.getDefinition?.(k)?.generation === 3) ? 1 : 0;
            case 'craft_count':
                return Math.min(spec.target, crafted.length);
            case 'greenery_nodes':
                return Math.min(spec.target, st.claimedGreeneryCount || 0);
            case 'landmark_nodes':
                return Math.min(spec.target, st.claimedLandmarkCount || 0);
            case 'water_nodes':
                return Math.min(spec.target, byType.water || 0);
            default:
                return Math.min(spec.target, totalAny);
        }
    }


    // Called by game.js whenever the player claims a map cache
    function recordCacheClaim(nodeOrType = null) {
        state = loadState();
        const itemType = typeof nodeOrType === 'string' ? nodeOrType : nodeOrType?.type;
        if (!state.claimedByType) state.claimedByType = {};
        if (itemType) {
            state.claimedByType[itemType] = (state.claimedByType[itemType] || 0) + 1;
        }
        if (nodeOrType && typeof nodeOrType === 'object') {
            if (nodeOrType.isGreenery) state.claimedGreeneryCount = (state.claimedGreeneryCount || 0) + 1;
            if (nodeOrType.isLandmark) state.claimedLandmarkCount = (state.claimedLandmarkCount || 0) + 1;
        }
        state.challengeProgress = computeChallengeProgress(todayContent.challenge, state);
        persist();
        render();
    }

    function recordCraft(itemKey) {
    state = loadState();
    if (!Array.isArray(state.craftedItemsToday)) state.craftedItemsToday = [];
    if (itemKey) state.craftedItemsToday.push(itemKey);
    state.challengeProgress = computeChallengeProgress(todayContent.challenge, state);
    persist();
    render();
    }

    const GEN1_POOL = ["stone", "wood", "water", "metal"];

    function rollRandomGen1Reward(amount = 1) {
        const randomType = GEN1_POOL[Math.floor(Math.random() * GEN1_POOL.length)];
        return { type: randomType, amount };
    }

    // Fetch queued daily content keyed by YYYY-MM-DD from Supabase RPC
    async function loadScheduledContent() {
        if (!window.GameAPI) return;
        try {
            const row = await window.GameAPI.getTodaySchedule();
            if (!row) return;

            const options = Array.isArray(row.puzzle_options) && row.puzzle_options.length > 0
                ? row.puzzle_options
                : FALLBACK_CONTENT.quiz.options;
            const answerIndex = typeof row.puzzle_answer_index === 'number'
                ? row.puzzle_answer_index
                : 0;

            todayContent = {
                ...FALLBACK_CONTENT,
                quiz: {
                    question: row.puzzle_question,
                    options,
                    answerIndex,
                    reward: { type: "stone", amount: 1 }
                },
                poll: row.poll_question ? {
                    question: row.poll_question,
                    options: row.poll_options || [],
                    reward: { type: "water", amount: 1 }
                } : null,
                challenge: parseChallengeSpec(row)
                };
                        } catch (err) {
                            console.warn("Using offline fallback dailies:", err.message);
                        }
    }

    function isResidentPlayer() {
    try {
        const raw = localStorage.getItem('bristol_player_profile_v1');
        if (!raw) return false;
        const profile = JSON.parse(raw);
        return Boolean(profile.isResident) && profile.outcode && profile.outcode !== 'Visitor';
    } catch {
        return false;
    }
    }

    function render() {
        // Re-check midnight rollover every time the tab opens
        state = loadState();
        const container = document.getElementById('dailies-content');
        if (!container) return;

        // If user is a Visitor, show upgrade prompt matching LeaderboardUI
        if (!isResidentPlayer()) {
            container.innerHTML = `
                <div class="placeholder-card" style="text-align: center; padding: 28px 18px;">
                    <div style="font-size: 36px; margin-bottom: 10px;">📅</div>
                    <h3 style="color: #ffb703; margin-bottom: 8px;">Resident Dailies</h3>
                    <p style="margin-bottom: 16px; line-height: 1.45;">
                        You are currently exploring as a <strong>Visitor</strong>. Link a Bristol postcode (BS1–BS49) to unlock daily check-in streaks, Bristol quiz questions, community polls, and daily challenges.
                    </p>
                    <button type="button" id="dailies-upgrade-btn" class="modal-primary-btn" style="max-width: 240px;">
                        Set Up Resident Account
                    </button>
                </div>
            `;
            document.getElementById('dailies-upgrade-btn')?.addEventListener('click', () => {
                if (window.OverlaysUI) window.OverlaysUI.openProfileModal();
            });
            return;
        }

        const quizOptions = todayContent.quiz.options || [];
        const correctIdx = Number(todayContent.quiz.answerIndex);
        const correctLabel = quizOptions[correctIdx] || "Solved";
        const activequizSelection = state.quizAttempted ? state.quizSelectedIndex : pendingQuizChoice;

        const activePollSelection = state.pollVote || pendingPollChoice;

        const pollCardHtml = todayContent.poll ? `
            <!-- 3. Daily Poll (18+ Residents Only) -->
            <div class="daily-card ${state.pollVote ? 'completed' : ''}">
                <div class="daily-card-top">
                    <span class="daily-badge">📊 Daily Poll</span>
                    <span class="daily-reward">+1 🎲 Gen 1</span>
                </div>
                <p class="daily-desc">${todayContent.poll.question}</p>
                <div class="poll-options">
                    ${todayContent.poll.options.map((opt, idx) => `
                        <button class="poll-opt-btn ${activePollSelection === opt ? 'selected' : ''}" 
                                data-opt="${opt}" data-index="${idx}" ${state.pollVote ? 'disabled' : ''}>
                            ${opt}
                        </button>
                    `).join('')}
                </div>
                <button class="daily-btn poll-submit-btn" id="btn-submit-poll"
                        ${(state.pollVote || !pendingPollChoice) ? 'disabled' : ''}>
                    ${state.pollVote
                        ? `Vote Submitted (${state.pollRewardText || 'Reward Claimed'})`
                        : pendingPollChoice
                            ? `Submit Vote: "${pendingPollChoice}"`
                            : 'Select an option to submit'}
                </button>
            </div>
        ` : '';

        container.innerHTML = `
            <div class="dailies-stack">
                <!-- 1. Daily Check-In -->
                <div class="daily-card ${state.checkedIn ? 'completed' : ''}">
                    <div class="daily-card-top">
                        <span class="daily-badge">✅ Daily Check-In</span>
                        <span class="daily-reward">Streak: ${state.streak} 🔥 | +1 🎲 Gen 1</span>
                    </div>
                    <p class="daily-desc">Log in each day after midnight to keep your Bristol explorer streak alive.</p>
                    <button class="daily-btn" id="btn-daily-checkin" ${state.checkedIn ? 'disabled' : ''}>
                        ${state.checkedIn
                            ? `Checked In (${state.checkinRewardText || 'Reward Claimed'})`
                            : 'Claim Daily Check-In'}
                    </button>
                </div>

                <!-- 2. Daily Quiz -->
                <div class="daily-card ${state.quizAttempted ? 'completed' : ''}">
                    <div class="daily-card-top">
                        <span class="daily-badge">🧩 Daily Quiz</span>
                        <span class="daily-reward">+1 🎲 Gen 1</span>
                    </div>
                    <p class="daily-desc">${todayContent.quiz.question}</p>
                    <div class="poll-options">
                        ${quizOptions.map((opt, idx) => {
                            let extraStyle = '';
                            let suffix = '';
                            if (state.quizAttempted) {
                                if (idx === correctIdx) {
                                    extraStyle = 'border-color: #4ad66d; color: #4ad66d;';
                                    suffix = ' ✅';
                                } else if (idx === state.quizSelectedIndex) {
                                    extraStyle = 'border-color: #f87171; color: #f87171;';
                                    suffix = ' ❌';
                                }
                            }
                            return `
                                <button class="poll-opt-btn quiz-opt-btn ${activequizSelection === idx ? 'selected' : ''}" 
                                        data-index="${idx}" style="${extraStyle}" ${state.quizAttempted ? 'disabled' : ''}>
                                    ${opt}${suffix}
                                </button>
                            `;
                        }).join('')}
                    </div>
                    <button class="daily-btn" id="btn-daily-quiz"
                            ${(state.quizAttempted || pendingQuizChoice === null) ? 'disabled' : ''}>
                        ${state.quizAttempted
                            ? (state.quizSolved
                                ? `Correct! (${state.quizRewardText || 'Reward Claimed'})`
                                : `Incorrect — Answer: ${correctLabel}`)
                            : pendingQuizChoice !== null
                                ? `Submit Answer: "${quizOptions[pendingQuizChoice]}"`
                                : 'Select an answer to submit'}
                    </button>
                </div>

                ${pollCardHtml}

                <!-- 4. Daily Sponsor (No Reward Button) -->
                <div class="daily-card">
                    <div class="daily-card-top">
                        <span class="daily-badge">📣 Daily Sponsor</span>
                    </div>
                    <p class="daily-desc" style="color: #94a3b8; margin-bottom: 0;">
                        Local Bristol partner perks and community spotlights are coming soon.
                    </p>
                </div>

                <!-- 5. Daily Challenge -->
                <div class="daily-card ${state.challengeClaimed ? 'completed' : ''}">
                    <div class="daily-card-top">
                        <span class="daily-badge">🎯 Daily Challenge</span>
                        <span class="daily-reward">+1 🎲 Gen 1</span>
                    </div>
                    <p class="daily-desc"><strong>${todayContent.challenge.title}:</strong> ${todayContent.challenge.description}</p>
                    <button class="daily-btn" id="btn-daily-challenge" 
                            ${(state.challengeClaimed || state.challengeProgress < todayContent.challenge.target) ? 'disabled' : ''}>
                        ${state.challengeClaimed 
                            ? `Challenge Complete (${state.challengeRewardText || 'Reward Claimed'})` 
                            : state.challengeProgress >= todayContent.challenge.target 
                                ? 'Claim Challenge Reward' 
                                : `Progress: ${state.challengeProgress} / ${todayContent.challenge.target}`}
                    </button>
                </div>

            </div>
        `;

        bindEvents();
    }

    function bindEvents() {
        const checkinBtn = document.getElementById('btn-daily-checkin');
        if (checkinBtn && !state.checkedIn) {
            checkinBtn.addEventListener('click', () => {
                state.checkedIn = true;
                state.streak += 1;
                state.checkinRewardText = awardPlayer(rollRandomGen1Reward(1));
                persist();
                window.dispatchEvent(new Event('gameProgressUpdated'));
                render();
            });
        }

        // quiz option selection
        document.querySelectorAll('.quiz-opt-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                if (state.quizAttempted) return;
                pendingQuizChoice = Number(btn.dataset.index);
                render();
            });
        });

        // quiz answer submission (only awards collectible if correct)
        const quizBtn = document.getElementById('btn-daily-quiz');
        if (quizBtn && !state.quizAttempted && pendingQuizChoice !== null) {
            quizBtn.addEventListener('click', () => {
                const chosenIdx = pendingQuizChoice;
                const isCorrect = chosenIdx === Number(todayContent.quiz.answerIndex);

                state.quizAttempted = true;
                state.quizSelectedIndex = chosenIdx;
                state.quizSolved = isCorrect;
                pendingQuizChoice = null;

                if (isCorrect) {
                    state.quizRewardText = awardPlayer(rollRandomGen1Reward(1));
                } else {
                    state.quizRewardText = "";
                }

                persist();
                render();
            });
        }

        // Poll option selection
        document.querySelectorAll('.poll-opt-btn:not(.quiz-opt-btn)').forEach(btn => {
            btn.addEventListener('click', () => {
                if (state.pollVote) return;
                pendingPollChoice = btn.dataset.opt;
                render();
            });
        });

        // Poll submission (also records vote in Supabase poll_votes)
        const submitPollBtn = document.getElementById('btn-submit-poll');
        if (submitPollBtn && !state.pollVote && pendingPollChoice && todayContent.poll) {
            submitPollBtn.addEventListener('click', async () => {
                const chosenOpt = pendingPollChoice;
                const optIndex = todayContent.poll.options.indexOf(chosenOpt);
                submitPollBtn.disabled = true;

                try {
                    if (window.GameAPI && optIndex >= 0 && navigator.onLine) {
                        await window.GameAPI.submitPollVote(optIndex);
                    }
                } catch (err) {
                    console.warn("Poll cloud submit warning:", err.message);
                }

                state.pollVote = chosenOpt;
                pendingPollChoice = null;
                state.pollRewardText = awardPlayer(rollRandomGen1Reward(1));
                persist();
                render();
            });
        }

        const challengeBtn = document.getElementById('btn-daily-challenge');
        if (challengeBtn && !state.challengeClaimed && state.challengeProgress >= todayContent.challenge.target) {
            challengeBtn.addEventListener('click', () => {
                state.challengeClaimed = true;
                state.challengeRewardText = awardPlayer(rollRandomGen1Reward(1));
                persist();
                render();
            });
        }
    }

    // Preload external schedule once on startup
    loadScheduledContent().then(() => render());

    return { render, recordCacheClaim, recordCraft };
})();


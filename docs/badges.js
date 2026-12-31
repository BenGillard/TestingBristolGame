window.BadgesUI = (function () {
    const UNLOCKED_KEY = 'bristol_badges_v1';
    let currentFilter = 'all'; // 'all' | 'unlocked' | 'locked'

    const BADGES = [
        // --- Exploration Milestones ---
        {
            id: 'first_cache',
            icon: '🧭',
            title: 'First Footsteps',
            desc: 'Claim your first Mystery Cache in Bristol.',
            progress: (s) => ({ current: Math.min(s.totalClaimed, 1), target: 1 }),
            check: (s) => s.totalClaimed >= 1
        },
        {
            id: 'ten_caches',
            icon: '🎒',
            title: 'Bristol Rambler',
            desc: 'Claim 10 Mystery Caches across the city.',
            progress: (s) => ({ current: Math.min(s.totalClaimed, 10), target: 10 }),
            check: (s) => s.totalClaimed >= 10
        },
        {
            id: 'hundred_caches',
            icon: '🥾',
            title: 'Turbo Islander',
            desc: 'Claim 100 Mystery Caches across Bristol.',
            progress: (s) => ({ current: Math.min(s.totalClaimed, 100), target: 100 }),
            check: (s) => s.totalClaimed >= 100
        },
        {
            id: 'thousand_caches',
            icon: '👑',
            title: 'Call me Cabot',
            desc: 'Claim 10000 Mystery Caches in total.',
            progress: (s) => ({ current: Math.min(s.totalClaimed, 10000), target: 10000 }),
            check: (s) => s.totalClaimed >= 10000
        },

        // --- Resource & Crafting Badges ---
        {
            id: 'resource_hoarder',
            icon: '📦',
            title: 'Horfield Hoarder',
            desc: 'Hold 100 or more base resources in your bag at once.',
            progress: (s) => ({ current: Math.min(s.currentResources, 100), target: 100 }),
            check: (s) => s.currentResources >= 100
        },
        {
            id: 'first_craft',
            icon: '🔥',
            title: 'Forging ahead',
            desc: 'Forge your first 2nd-Generation item.',
            progress: (s) => ({ current: Math.min(s.discoveredCount, 1), target: 1 }),
            check: (s) => s.discoveredCount >= 1
        },
        {
            id: 'master_forger',
            icon: '🏆',
            title: 'Brunel\'s Apprentice',
            desc: 'Discover all 2nd-Generation recipes.',
            progress: (s) => {
                const g = s.genProgress?.[2] || { discovered: 0, total: 6 };
                return { current: Math.min(g.discovered, g.total), target: g.total };
            },
            check: (s) => {
                const g = s.genProgress?.[2];
                return Boolean(g && g.total > 0 && g.discovered >= g.total);
            }
        },
        {
            id: 'master_forger_gen3',
            icon: '⚗️',
            title: 'Brunel\'s Assistant',
            desc: 'Discover all 3rd-Generation recipes.',
            progress: (s) => {
                const g = s.genProgress?.[3] || { discovered: 0, total: 1 };
                return { current: Math.min(g.discovered, g.total), target: g.total };
            },
            check: (s) => {
                const g = s.genProgress?.[3];
                return Boolean(g && g.total > 0 && g.discovered >= g.total);
            }
        },


        // --- Daily Streaks & Community ---
        {
            id: 'streak_7',
            icon: '🎈',
            title: 'A week in Bristol',
            desc: 'Reach a 7-day check-in streak.',
            progress: (s) => ({ current: Math.min(s.streak, 7), target: 7 }),
            check: (s) => s.streak >= 7
        },
        {
            id: 'streak_31',
            icon: '✈️',
            title: 'A month in Bristol',
            desc: 'Reach a 31-day check-in streak.',
            progress: (s) => ({ current: Math.min(s.streak, 31), target: 31 }),
            check: (s) => s.streak >= 31
        },
        {
            id: 'streak_365',
            icon: '🚀',
            title: 'A year in Bristol',
            desc: 'Reach a 365-day check-in streak.',
            progress: (s) => ({ current: Math.min(s.streak, 365), target: 365 }),
            check: (s) => s.streak >= 365
        },
        {
            id: 'resident',
            icon: '🌉',
            title: 'You know about the bridge',
            desc: 'Register as an official Bristol Resident.',
            progress: (s) => ({ current: s.isResident ? 1 : 0, target: 1 }),
            check: (s) => s.isResident
        },
        {
            id: 'all_rounder',
            icon: '🌟',
            title: 'Cheers Drive',
            desc: 'Become a Resident, discover 3 recipes, and claim 15 caches.',
            progress: (s) => {
                const steps = (s.isResident ? 1 : 0)
                            + (s.discoveredCount >= 3 ? 1 : 0)
                            + (s.totalClaimed >= 15 ? 1 : 0);
                return { current: steps, target: 3 };
            },
            check: (s) => s.isResident && s.discoveredCount >= 3 && s.totalClaimed >= 15
        },

        // --- Trail Completion Badges ---
        {
        id: 'first_trail',
        icon: '🗝️',
        title: 'The keys to the city',
        desc: 'Collect every key and unlock your first Trail Chest.',
        progress: (s) => ({ current: Math.min(s.trailsCompleted, 1), target: 1 }),
        check: (s) => s.trailsCompleted >= 1
        },
        {
        id: 'three_trails',
        icon: '🏴‍☠️',
        title: 'Blackbeard\'s Booty',
        desc: 'Complete 3 Bristol Trails.',
        progress: (s) => ({ current: Math.min(s.trailsCompleted, 3), target: 3 }),
        check: (s) => s.trailsCompleted >= 3
        }

    ];

    // --- Toast Notification Queue ---
    let toastQueue = [];
    let isToastShowing = false;

    function ensureToastElement() {
        let el = document.getElementById('badge-unlock-toast');
        if (el) return el;

        el = document.createElement('div');
        el.id = 'badge-unlock-toast';
        el.style.cssText = `
            position: fixed;
            top: -110px;
            left: 50%;
            transform: translateX(-50%);
            z-index: 10000;
            display: flex;
            align-items: center;
            gap: 12px;
            width: min(92vw, 360px);
            padding: 12px 16px;
            background: rgba(13, 27, 42, 0.96);
            color: #e0e1dd;
            border: 2px solid #ffb703;
            border-radius: 14px;
            box-shadow: 0 8px 24px rgba(0, 0, 0, 0.45);
            backdrop-filter: blur(8px);
            transition: top 0.35s cubic-bezier(0.22, 1, 0.36, 1);
            cursor: pointer;
            user-select: none;
        `;

        el.innerHTML = `
            <div id="badge-toast-icon" style="font-size: 30px; line-height: 1;">🏆</div>
            <div style="flex: 1; min-width: 0;">
                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #ffb703;">
                    Badge Unlocked!
                </div>
                <div id="badge-toast-title" style="font-size: 15px; font-weight: 700; color: #ffffff; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    Badge Title
                </div>
                <div id="badge-toast-desc" style="font-size: 12px; color: #cbd5e1; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                    Description
                </div>
            </div>
        `;

        el.addEventListener('click', () => {
            el.style.top = '-110px';
            if (window.TabRouter) window.TabRouter.switchTo('tab-badges');
        });

        document.body.appendChild(el);
        return el;
    }

    function enqueueToast(badge) {
        toastQueue.push(badge);
        if (!isToastShowing) processToastQueue();
    }

    function processToastQueue() {
        if (toastQueue.length === 0) {
            isToastShowing = false;
            return;
        }

        isToastShowing = true;
        const badge = toastQueue.shift();
        const toastEl = ensureToastElement();

        document.getElementById('badge-toast-icon').textContent = badge.icon;
        document.getElementById('badge-toast-title').textContent = badge.title;
        document.getElementById('badge-toast-desc').textContent = badge.desc;


        requestAnimationFrame(() => {
            toastEl.style.top = '16px';
        });

        setTimeout(() => {
            toastEl.style.top = '-110px';
            setTimeout(processToastQueue, 400);
        }, 3200);
    }

    // --- State & Evaluation ---
    function getUnlockedIds() {
        try {
            return JSON.parse(localStorage.getItem(UNLOCKED_KEY) || '[]');
        } catch {
            return [];
        }
    }

    function gatherStats() {
        const CM = window.CollectibleManager;
        const dailies = JSON.parse(localStorage.getItem('bristol_dailies_v1') || '{}');
        const profile = JSON.parse(localStorage.getItem('bristol_player_profile_v1') || '{}');
        const rawSave = JSON.parse(localStorage.getItem('bristol_game_save_v2') || '{}');

        const discovered = CM ? CM.getDiscovered() : [];
        const definitions = CM ? CM.getCatalogDefinitions() : [];
        const trailsCompleted = Array.isArray(rawSave.openedTrailChestIds) ? rawSave.openedTrailChestIds.length : 0;

        // Group total & discovered counts by generation (excluding 'unique' items)
        const genProgress = {};
        definitions.forEach(def => {
            if (def.category === 'unique') return;
            const gen = Number(def.generation);
            if (!Number.isFinite(gen) || gen <= 1) return;

            if (!genProgress[gen]) {
                genProgress[gen] = { discovered: 0, total: 0 };
            }
            genProgress[gen].total += 1;
            if (discovered.includes(def.item_key)) {
                genProgress[gen].discovered += 1;
            }
        });

        const inv = CM ? CM.getInventory() : {};
        const crafted = CM ? CM.getCrafted() : {};

        const currentResources = Object.values(inv).reduce((a, b) => a + (Number(b) || 0), 0);
        const totalCraftedItems = Object.values(crafted).reduce((a, b) => a + (Number(b) || 0), 0);
        const fallbackTotal = currentResources + (totalCraftedItems * 2);

        return {
            totalClaimed: typeof rawSave.totalClaimed === 'number' ? rawSave.totalClaimed : fallbackTotal,
            currentResources,
            totalCraftedItems,
            discoveredCount: discovered.length,
            genProgress,
            streak: dailies.streak || 0,
            isResident: Boolean(profile.isResident),
            trailsCompleted
        };
    }

    function evaluateAndNotify() {
        const stats = gatherStats();
        const unlocked = new Set(getUnlockedIds());
        let newlyUnlocked = [];

        BADGES.forEach(badge => {
            if (!unlocked.has(badge.id) && badge.check(stats)) {
                unlocked.add(badge.id);
                newlyUnlocked.push(badge);
            }
        });

        if (newlyUnlocked.length > 0) {
            localStorage.setItem(UNLOCKED_KEY, JSON.stringify([...unlocked]));
            newlyUnlocked.forEach(enqueueToast);
        }

        if (window.GameAPI && window.GameAPI.syncUnlockedBadges) {
        window.GameAPI.syncUnlockedBadges([...unlocked]);
        }

        if (newlyUnlocked.length > 0) {
            localStorage.setItem(UNLOCKED_KEY, JSON.stringify([...unlocked]));
            newlyUnlocked.forEach(badge => {
                enqueueToast(badge);
                if (window.CollectibleManager?.setXp && window.CollectibleManager?.getXp) {
                    window.CollectibleManager.setXp(window.CollectibleManager.getXp() + 10);
                }
                if (window.GameAPI?.claimBadgeXp) {
                    window.GameAPI.claimBadgeXp(badge.id);
                }
            });
        }


        const container = document.getElementById('badges-content');
        if (container && container.offsetParent !== null) {
            render();
        }

    }

    function setFilter(filter) {
        currentFilter = filter;
        render();
    }

    function render() {
        const container = document.getElementById('badges-content');
        if (!container) return;

        const stats = gatherStats();
        const unlockedSet = new Set(getUnlockedIds());

        BADGES.forEach(b => {
            if (b.check(stats)) unlockedSet.add(b.id);
        });
        localStorage.setItem(UNLOCKED_KEY, JSON.stringify([...unlockedSet]));

        const totalCount = BADGES.length;
        const unlockedCount = unlockedSet.size;
        const lockedCount = totalCount - unlockedCount;
                const visibleBadges = BADGES.filter(b => {
            const isUnlocked = unlockedSet.has(b.id);
            if (currentFilter === 'unlocked') return isUnlocked;
            if (currentFilter === 'locked') return !isUnlocked;
            return true;
        });

        const filters = [
            { id: 'all', label: `All (${totalCount})` },
            { id: 'unlocked', label: `Unlocked (${unlockedCount})` },
            { id: 'locked', label: `Locked (${lockedCount})` }
        ];

        const emptyMsg = currentFilter === 'unlocked'
            ? 'No badges unlocked yet—explore Bristol to earn your first!'
            : 'Incredible! You have unlocked every Bristol badge.';

        container.innerHTML = `
            <h3 class="inv-section-title">Explorer Badges (${unlockedCount}/${totalCount})</h3>

            <div class="badge-filter-bar" style="display: flex; gap: 8px; margin-bottom: 14px;">
                ${filters.map(f => {
                    const active = currentFilter === f.id;
                    return `
                        <button
                            type="button"
                            data-badge-filter="${f.id}"
                            style="
                                flex: 1;
                                padding: 7px 10px;
                                border-radius: 999px;
                                font-size: 12px;
                                font-weight: 700;
                                cursor: pointer;
                                border: 1px solid ${active ? '#ffb703' : 'rgba(255, 255, 255, 0.16)'};
                                background: ${active ? '#ffb703' : 'rgba(255, 255, 255, 0.06)'};
                                color: ${active ? '#0d1b2a' : '#e0e1dd'};
                                transition: all 0.2s ease;
                            "
                        >${f.label}</button>
                    `;
                }).join('')}
            </div>

            ${visibleBadges.length === 0 ? `
                <div class="field-hint" style="text-align: center; padding: 28px 12px; font-size: 13px;">
                    ${emptyMsg}
                </div>
            ` : `
                <div class="inv-grid">
                    ${visibleBadges.map(badge => {
                        const isUnlocked = unlockedSet.has(badge.id);
                        const { current, target } = badge.progress(stats);
                        const displayCurrent = isUnlocked ? target : current;
                        const pct = Math.min(100, Math.round((displayCurrent / target) * 100));
                        const barColor = isUnlocked ? '#2ec4b6' : '#ffb703';

                        return `
                            <div class="inv-box ${isUnlocked ? 'discovered-box' : 'unknown-box'}" style="display: flex; flex-direction: column; justify-content: space-between; position: relative;">

                            ${isUnlocked ? `
                                <button type="button"
                                data-share-badge="${badge.id}"
                                aria-label="Share ${badge.title} badge"
                                title="Share badge"
                                style="
                                    position: absolute; top: 6px; right: 6px;
                                    width: 26px; height: 26px; padding: 0;
                                    display: flex; align-items: center; justify-content: center;
                                    border-radius: 50%;
                                    border: 1px solid rgba(46, 196, 182, 0.45);
                                    background: rgba(13, 27, 42, 0.75);
                                    color: #2ec4b6; cursor: pointer;
                                ">
                                <svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
                                    <circle cx="18" cy="5" r="3"></circle>
                                    <circle cx="6" cy="12" r="3"></circle>
                                    <circle cx="18" cy="19" r="3"></circle>
                                    <line x1="8.59" y1="13.51" x2="15.42" y2="17.49"></line>
                                    <line x1="15.41" y1="6.51" x2="8.59" y2="10.49"></line>
                                </svg>
                                </button>
                            ` : ''}

                                <div>
                                    <div class="inv-icon">${isUnlocked ? badge.icon : '🔒'}</div>
                                    <div class="inv-name">${badge.title}</div>
                                    <div class="field-hint" style="font-size: 11px; margin-top: 4px;">${badge.desc}</div>
                                </div>
                                <div style="width: 100%; margin-top: 10px;">
                                    <div style="display: flex; justify-content: space-between; font-size: 10px; font-weight: 600; color: ${isUnlocked ? '#2ec4b6' : '#94a3b8'}; margin-bottom: 4px;">
                                        <span>${isUnlocked ? 'Unlocked' : 'Progress'}</span>
                                        <span>${displayCurrent} / ${target}</span>
                                    </div>
                                    <div style="width: 100%; height: 6px; background: rgba(255, 255, 255, 0.12); border-radius: 999px; overflow: hidden;">
                                        <div style="width: ${pct}%; height: 100%; background: ${barColor}; border-radius: 999px; transition: width 0.3s ease;"></div>
                                    </div>
                                </div>
                            </div>
                        `;
                    }).join('')}
                </div>
            `}
        `;

    container.querySelectorAll('[data-share-badge]').forEach(btn => {
        btn.addEventListener('click', async () => {
        const msg = await window.PublicProfileUI?.shareBadge(btn.dataset.shareBadge);
            if (msg) {
                const orig = btn.textContent;
                btn.textContent = `✓`;
                setTimeout(() => { btn.textContent = orig; }, 2000);
            }
        });
    });


        container.querySelectorAll('[data-badge-filter]').forEach(btn => {
            btn.addEventListener('click', () => {
                setFilter(btn.getAttribute('data-badge-filter'));
            });
        });
    }

    ['gameProgressUpdated', 'inventorySynced', 'profileUpdated', 'catalogLoaded'].forEach(evt => {
    window.addEventListener(evt, evaluateAndNotify);
    });

    window.addEventListener('DOMContentLoaded', () => {
        if (!localStorage.getItem('bristol_game_save_v2') && !localStorage.getItem('bristol_player_profile_v1')) {
            localStorage.removeItem(UNLOCKED_KEY);
        }
    });

    return {
        render,
        evaluateAndNotify,
        setFilter,
        getBadges: () => BADGES,
        getUnlockedIds,
        getStats: gatherStats
    };

})();


window.BadgesUI = (function () {
    const BADGES = [
        {
            id: 'first_cache',
            icon: '🧭',
            title: 'First Footsteps',
            desc: 'Claim your first Mystery Cache in Bristol.',
            check: (stats) => stats.totalFound >= 1
        },
        {
            id: 'ten_caches',
            icon: '🎒',
            title: 'Bristol Rambler',
            desc: 'Discover 10 collectibles across the city.',
            check: (stats) => stats.totalFound >= 10
        },
        {
            id: 'first_craft',
            icon: '🔥',
            title: 'Apprentice Forger',
            desc: 'Discover your first 2nd-Generation item.',
            check: (stats) => stats.discoveredCount >= 1
        },
        {
            id: 'master_forger',
            icon: '⚗️',
            title: 'Master Alchemist',
            desc: 'Unlock all 6 2nd-Generation recipes.',
            check: (stats) => stats.discoveredCount >= 6
        },
        {
            id: 'streak_3',
            icon: '🔥',
            title: '3-Day Explorer',
            desc: 'Reach a 3-day check-in streak.',
            check: (stats) => stats.streak >= 3
        },
        {
            id: 'resident',
            icon: '🌉',
            title: 'BS Local',
            desc: 'Register as a Bristol Resident.',
            check: (stats) => stats.isResident
        }
    ];

    function gatherStats() {
        const CM = window.CollectibleManager;
        const dailies = JSON.parse(localStorage.getItem('bristol_dailies_v1') || '{}');
        const profile = JSON.parse(localStorage.getItem('bristol_player_profile_v1') || '{}');
        const inv = CM ? CM.getInventory() : {};
        const crafted = CM ? CM.getCrafted() : {};
        const discovered = CM ? CM.getDiscovered() : [];

        const gen1Sum = Object.values(inv).reduce((a, b) => a + (Number(b) || 0), 0);
        const gen2Sum = Object.values(crafted).reduce((a, b) => a + (Number(b) || 0), 0);

        return {
            totalFound: gen1Sum + (gen2Sum * 2),
            discoveredCount: discovered.length,
            streak: dailies.streak || 0,
            isResident: Boolean(profile.isResident)
        };
    }

    function render() {
        const container = document.getElementById('badges-content');
        if (!container) return;

        const stats = gatherStats();
        const unlockedCount = BADGES.filter(b => b.check(stats)).length;

        container.innerHTML = `
            <h3 class="inv-section-title">Explorer Badges (${unlockedCount}/${BADGES.length})</h3>
            <div class="inv-grid">
                ${BADGES.map(badge => {
                    const unlocked = badge.check(stats);
                    return `
                        <div class="inv-box ${unlocked ? 'discovered-box' : 'unknown-box'}">
                            <div class="inv-icon">${unlocked ? badge.icon : '🔒'}</div>
                            <div class="inv-name">${badge.title}</div>
                            <div class="field-hint" style="font-size: 11px; margin-top: 4px;">${badge.desc}</div>
                        </div>
                    `;
                }).join('')}
            </div>
        `;
    }

    return { render };
})();

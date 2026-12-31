window.LeaderboardUI = (function() {
    let activeSubTab = "postcodes";   // "postcodes" | "players"
    let activeTimeframe = "weekly";   // "weekly" | "monthly" | "all_time"

    const TIMEFRAME_LABELS = {
        weekly: "This Week",
        monthly: "This Month",
        all_time: "All Time"
    };

    const BS_AREA_NAMES = {
        BS1: "City Centre / Harbourside / Redcliffe",
        BS2: "Kingsdown / St Pauls / St Philips",
        BS3: "Bedminster / Southville",
        BS4: "Brislington / Knowle",
        BS5: "Easton / St George",
        BS6: "Redland / Cotham / Montpelier",
        BS7: "Bishopston / Horfield",
        BS8: "Clifton / Hotwells",
        BS9: "Westbury-on-Trym / Stoke Bishop",
        BS10: "Henbury / Southmead",
        BS11: "Avonmouth / Shirehampton",
        BS13: "Bedminster Down / Hartcliffe",
        BS14: "Hengrove / Stockwood",
        BS15: "Kingswood / Hanham",
        BS16: "Fishponds / Downend / Frenchay",
        BS20: "Portishead / Pill",
        BS21: "Clevedon",
        BS22: "Worle",
        BS23: "Weston-super-Mare",
        BS24: "Lympsham",
        BS25: "Winscombe",
        BS26: "Axbridge",
        BS27: "Cheddar",
        BS28: "Wedmore",
        BS29: "Banwell",
        BS30: "Bitton / Longwell Green",
        BS31: "Keynsham",
        BS32: "Almondsbury",
        BS34: "Patchway / Filton / Cribbs Causeway",
        BS35: "Thornbury / Severn Beach",
        BS36: "Winterbourne",
        BS37: "Yate / Chipping Sodbury",
        BS39: "Paulton",
        BS40: "Chew Vale / Blagdon",
        BS41: "Long Ashton / Dundry",
        BS48: "Backwell / Nailsea",
        BS49: "Congresbury"
    };

    function escapeHtml(str) {
        return String(str)
            .replace(/&/g, "&amp;")
            .replace(/</g, "&lt;")
            .replace(/>/g, "&gt;")
            .replace(/"/g, "&quot;");
    }

    // Calculate current player's total collectibles from local save
    function getLocalPlayerTotal() {
        const CM = window.CollectibleManager;
        if (!CM) return 0;

        const inv = CM.getInventory() || {};
        const crafted = CM.getCrafted() || {};

        const gen1Total = Object.values(inv).reduce((sum, n) => sum + (Number(n) || 0), 0);
        const gen2Total = Object.values(crafted).reduce((sum, n) => sum + (Number(n) || 0), 0);

        return gen1Total + gen2Total;
    }

    // FIX 1: Accept `timeframe` parameter here
    async function fetchLeaderboardData(timeframe) {
        let profile = { username: "Bristol Explorer", avatar: "🧭", outcode: "BS5" };
        try {
            if (window.UserAccountService && window.UserAccountService.getProfile) {
                const loaded = await window.UserAccountService.getProfile();
                if (loaded) profile = loaded;
            }
        } catch (err) {
            console.warn("Using default profile for leaderboard:", err.message);
        }

        const userOutcode = profile.outcode;

        if (window.GameAPI && navigator.onLine) {
            try {
                const [rawOutcodes, rawPlayers] = await Promise.all([
                    window.GameAPI.getOutcodeLeaderboard(timeframe),
                    window.GameAPI.getIndividualLeaderboard(timeframe)
                ]);

                const postcodes = (rawOutcodes || []).map((row, idx) => ({
                    rank: idx + 1,
                    code: row.outcode,
                    name: BS_AREA_NAMES[row.outcode] || "Bristol District",
                    players: row.active_residents,
                    total: row.score ?? row.total_points ?? 0,
                    isUserDistrict: row.outcode === userOutcode
                }));

                const players = (rawPlayers || []).map((row, idx) => ({
                    rank: idx + 1,
                    username: row.username,
                    avatar: row.avatar || "🧭",
                    avatarType: row.avatar_type || "emoji",
                    postcode: row.outcode || "Visitor",
                    xp: row.xp ?? 0,
                    level: row.level ?? 1,
                    total: row.score ?? row.total_discovered ?? 0,
                    isCurrentUser: row.username === profile.username
                }));


                return { isLiveBackend: true, profile, postcodes, players };
            } catch (err) {
                console.warn("Leaderboard fetch failed, showing offline preview:", err.message);
            }
        }

        return { isLiveBackend: false, profile, postcodes: [], players: [] };
    }

    async function render() {
        const container = document.getElementById('leaderboard-content');
        if (!container) return;

        const data = await fetchLeaderboardData(activeTimeframe);
        const isVisitor = !data.profile.isResident || data.profile.outcode === 'Visitor';

        if (isVisitor) {
            container.innerHTML = `
                <div class="placeholder-card" style="text-align: center; padding: 28px 18px;">
                    <div style="font-size: 36px; margin-bottom: 10px;">🏆</div>
                    <h3 style="color: #ffb703; margin-bottom: 8px;">Resident Leaderboards</h3>
                    <p style="margin-bottom: 16px; line-height: 1.45;">
                        You are currently exploring as a <strong>Visitor</strong>. Link a Bristol postcode (BS1–BS49) to unlock district standings and top explorer rankings.
                    </p>
                    <button type="button" id="lb-upgrade-btn" class="modal-primary-btn" style="max-width: 240px;">
                        Set Up Resident Account
                    </button>
                </div>
            `;
            document.getElementById('lb-upgrade-btn')?.addEventListener('click', () => {
                if (window.OverlaysUI) window.OverlaysUI.openProfileModal();
            });
            return;
        }

        container.innerHTML = `
            <div class="lb-wrapper">
                <!-- Sub-tab Switcher -->
                <div class="lb-toggle-bar">
                    <button class="lb-toggle-btn ${activeSubTab === 'postcodes' ? 'active' : ''}" data-lb-view="postcodes">
                        🏘️ BS Postcodes
                    </button>
                    <button class="lb-toggle-btn ${activeSubTab === 'players' ? 'active' : ''}" data-lb-view="players">
                        🧭 Top Explorers
                    </button>
                </div>

                <!-- FIX 3: Timeframe Switcher (Weekly / Monthly / All Time) -->
                <div class="lb-timeframe-bar">
                    ${Object.entries(TIMEFRAME_LABELS).map(([key, label]) => `
                        <button class="lb-time-btn ${activeTimeframe === key ? 'active' : ''}" data-lb-time="${key}">
                            ${label}
                        </button>
                    `).join('')}
                </div>

                <!-- Offline / Preview Banner -->
                ${!data.isLiveBackend ? `
                    <div class="lb-preview-banner">
                        Live server sync coming soon — showing preview rankings for <strong>${escapeHtml(data.profile.username)}</strong> (${escapeHtml(data.profile.outcode)}) with your real local tally (${getLocalPlayerTotal()} items).
                    </div>
                ` : ''}

                <!-- Leaderboard Rows -->
                <div class="lb-list">
                    ${activeSubTab === 'postcodes'
                        ? renderPostcodeRows(data.postcodes)
                        : renderPlayerRows(data.players)}
                </div>
            </div>
        `;

        container.querySelectorAll('.lb-toggle-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                activeSubTab = btn.dataset.lbView;
                render();
            });
        });

        container.querySelectorAll('.lb-time-btn').forEach(btn => {
            btn.addEventListener('click', () => {
                activeTimeframe = btn.dataset.lbTime;
                render();
            });
        });

        container.querySelectorAll('[data-player-username]').forEach(rowEl => {
            rowEl.addEventListener('click', () => {
                const uname = rowEl.getAttribute('data-player-username');
                    if (uname && window.PublicProfileUI) {
                    window.PublicProfileUI.openPlayerSummary(uname);
                    }
                });
            });
    }

    function renderPostcodeRows(rows) {
        if (!rows || rows.length === 0) {
            return `<div class="placeholder-card">No registered BS residents on the board yet — open your Profile (👤) to claim your district!</div>`;
        }
        return rows.map(row => `
            <div class="lb-row ${row.isUserDistrict ? 'highlight-row' : ''}">
                <div class="lb-rank">#${row.rank}</div>
                <div class="lb-info">
                    <div class="lb-primary">${escapeHtml(row.code)} <span class="lb-sub-inline">${escapeHtml(row.name)}</span></div>
                    <div class="lb-secondary">${row.players} linked explorers${row.isUserDistrict ? ' • Your District' : ''}</div>
                </div>
                <div class="lb-score">
                    <span class="lb-score-num">${row.total.toLocaleString()}</span>
                    <span class="lb-score-label">items</span>
                </div>
            </div>
        `).join('');
    }

    function renderPlayerRows(rows) {
        if (!rows || rows.length === 0) {
            return `<div class="placeholder-card">No ranked explorers yet — register as a Resident in your Profile (👤) to appear here!</div>`;
        }
        return rows.map(row => {
            const isImg = row.avatarType === 'image' || String(row.avatar || '').startsWith('data:image/');
            const avatarHtml = row.avatar
                ? (isImg ? `<img src="${row.avatar}" alt="" class="lb-avatar-img" /> ` : `${escapeHtml(row.avatar)} `)
                : '';
            return `
                <div class="lb-row ${row.isCurrentUser ? 'highlight-row' : ''}"
                    data-player-username="${escapeHtml(row.username)}"
                    style="cursor: pointer;">
                    <div class="lb-rank">#${row.rank}</div>
                    <div class="lb-info">
                        <div class="lb-primary">${avatarHtml}${escapeHtml(row.username)}${row.isCurrentUser ? ' (You)' : ''}</div>
                        <div class="lb-secondary">District: ${escapeHtml(row.postcode)}</div>
                        <span class="lvl-pill">Lvl ${row.level || 1}</span>
                    </div>
                    <div class="lb-score">
                        <span class="lb-score-num">${row.total.toLocaleString()}</span>
                        <span class="lb-score-label">items</span>
                    </div>
                </div>
            `;
        }).join('');
    }


    window.addEventListener('profileUpdated', render);

    return { render };
})();

window.BulletinUI = (function () {
    const ITEM_ICONS = {
        stone: '🪨',
        wood: '🪵',
        water: '💧',
        metal: '⚙️',
        greenery: '🌿',
        paper: '📜',
        clay: '🏺',
        sparks: '✨',
        timber: '🪚',
        cobble: '🧱',
        steam: '♨️'
    };

    function formatTimeWindow(startsAt, endsAt) {
        const start = new Date(startsAt);
        const end = new Date(endsAt);
        const sameDay = start.toDateString() === end.toDateString();

        const startDay = start.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
        const startTime = start.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
        const endTime = end.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });

        if (sameDay) {
            return `${startDay} · ${startTime}–${endTime}`;
        }
        const endDay = end.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
        return `${startDay} ${startTime} – ${endDay} ${endTime}`;
    }

    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

        function formatTrailDates(startsAt, endsAt) {
        const opts = { day: 'numeric', month: 'short', year: 'numeric' };
        const startStr = new Date(startsAt).toLocaleDateString('en-GB', opts);
        const endStr = new Date(endsAt).toLocaleDateString('en-GB', opts);
        return `${startStr} – ${endStr}`;
    }

        function renderLeaderboardWinners(data) {
        const weekly = data?.weekly_winners;
        const monthly = data?.monthly_winners;
        if (!weekly && !monthly) return '';

        const renderBlock = (label, icon, accentColor, w) => {
            if (!w) return '';
            const isImg = w.top_player_avatar_type === 'image' || String(w.top_player_avatar || '').startsWith('data:image/');
            const avatarHtml = w.top_player_avatar
                ? (isImg
                    ? `<img src="${escapeHtml(w.top_player_avatar)}" alt="" style="width:18px;height:18px;border-radius:50%;vertical-align:middle;object-fit:cover;margin-right:4px;" />`
                    : `${escapeHtml(w.top_player_avatar)} `)
                : '🧭 ';

            return `
                <div style="
                    padding: 12px;
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 10px;
                    margin-top: 10px;
                ">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.05em; color: ${accentColor};">
                            ${icon} ${escapeHtml(label)}
                        </span>
                        <span style="font-size: 11px; color: #8d99ae;">${escapeHtml(w.period_label)}</span>
                    </div>
                    ${w.top_outcode ? `
                        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 13px; margin-bottom: 6px;">
                            <span style="color: #a8b2d1;">🏘️ Top Postcode: <strong style="color: #e0e1dd;">${escapeHtml(w.top_outcode)}</strong></span>
                            <span style="color: ${accentColor}; font-weight: 700;">${Number(w.top_outcode_points).toLocaleString()} pts</span>
                        </div>
                    ` : ''}
                    ${w.top_player_username ? `
                        <div style="display: flex; justify-content: space-between; align-items: center; font-size: 13px;">
                            <span style="color: #a8b2d1;">🧭 Top Explorer: <strong style="color: #e0e1dd;">${avatarHtml}${escapeHtml(w.top_player_username)}</strong></span>
                            <span style="color: ${accentColor}; font-weight: 700;">${Number(w.top_player_points).toLocaleString()} pts</span>
                        </div>
                    ` : ''}
                </div>
            `;
        };

        return `
            <div class="placeholder-card" style="padding: 18px; margin-top: 14px; text-align: left;">
                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #ffb703;">
                    🏆 Hall of Fame — Recent Winners
                </div>
                ${renderBlock('Weekly Champions', '⭐', '#ffb703', weekly)}
                ${renderBlock('Monthly Champions', '👑', '#4ad66d', monthly)}
            </div>
        `;
    }

    function renderActiveTrails(trails) {
        if (!Array.isArray(trails) || trails.length === 0) {
            return `
                <div class="placeholder-card" style="padding: 16px; margin-top: 14px; text-align: left;">
                    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #ffb703; margin-bottom: 6px;">
                        🗺️ Active Trails
                    </div>
                    <div style="font-size: 13px; color: #8d99ae;">
                        No active trails right now. Check back soon for new city mysteries!
                    </div>
                </div>
            `;
        }

        const trailsHtml = trails.map(trail => {
            const icon = trail.chest_icon || '🗝️';
            const hasProgress = Number.isFinite(trail.totalKeys) && trail.totalKeys > 0;
            const statusBadge = trail.isOpened
                ? '<span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(46, 196, 182, 0.18); color: #2ec4b6;">COMPLETED</span>'
                : hasProgress
                    ? `<span style="font-size: 11px; font-weight: 700; color: #ffb703; white-space: nowrap;">🗝️ ${trail.foundKeys}/${trail.totalKeys}</span>`
                    : '';

            return `
                <div style="
                    padding: 12px;
                    background: rgba(255, 255, 255, 0.04);
                    border: 1px solid rgba(255, 255, 255, 0.08);
                    border-radius: 10px;
                    margin-top: 10px;
                ">
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                        <div style="font-size: 14px; font-weight: 700; color: #e0e1dd;">
                            ${escapeHtml(icon)} ${escapeHtml(trail.title)}
                        </div>
                        ${statusBadge}
                    </div>
                    <div style="font-size: 12px; color: #38bdf8; margin-top: 3px;">
                        📅 ${formatTrailDates(trail.starts_at, trail.ends_at)}
                    </div>
                    ${trail.description
                        ? `<div style="font-size: 12px; color: #a8b2d1; margin-top: 6px; line-height: 1.4;">${escapeHtml(trail.description)}</div>`
                        : ''}
                </div>
            `;
        }).join('');

        return `
            <div class="placeholder-card" style="padding: 18px; margin-top: 14px; text-align: left;">
                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #ffb703;">
                    🗺️ Active Trails
                </div>
                ${trailsHtml}
            </div>
        `;
    }


    function renderPollChart(poll) {
        if (!poll || !Array.isArray(poll.results) || poll.results.length === 0) {
            return '';
        }

        const maxPct = Math.max(...poll.results.map(r => Number(r.percentage) || 0), 1);

        const barsHtml = poll.results.map(r => {
            const pct = Number(r.percentage) || 0;
            const votes = Number(r.votes) || 0;
            const isLeader = pct > 0 && pct === maxPct;
            const barColor = isLeader ? '#4ad66d' : '#5bc0be';

            return `
                <div style="margin-bottom: 12px;">
                    <div style="display: flex; justify-content: space-between; align-items: baseline; font-size: 13px; margin-bottom: 4px; gap: 8px;">
                        <span style="color: #e0e1dd; font-weight: ${isLeader ? '700' : '500'};">${escapeHtml(r.option)}</span>
                        <span style="color: ${isLeader ? '#4ad66d' : '#a8b2d1'}; font-variant-numeric: tabular-nums; white-space: nowrap;">
                            <strong>${pct.toFixed(1)}%</strong> (${votes})
                        </span>
                    </div>
                    <div style="width: 100%; height: 10px; background: rgba(255, 255, 255, 0.08); border-radius: 999px; overflow: hidden;">
                        <div style="width: ${Math.min(pct, 100)}%; height: 100%; background: ${barColor}; border-radius: 999px; transition: width 0.4s ease;"></div>
                    </div>
                </div>
            `;
        }).join('');

        return `
            <div class="placeholder-card" style="padding: 18px; margin-top: 14px; text-align: left;">
                <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 6px;">
                    <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #5bc0be;">
                        📊 Last Week's Poll Results
                    </span>
                    <span style="font-size: 11px; color: #8d99ae;">${escapeHtml(poll.poll_date)}</span>
                </div>
                <div style="font-size: 15px; font-weight: 700; color: #e0e1dd; margin-bottom: 14px;">
                    ${escapeHtml(poll.poll_question)}
                </div>
                ${barsHtml}
                <div style="font-size: 11px; color: #8d99ae; text-align: right; margin-top: 6px;">
                    Total Resident Votes: ${Number(poll.total_votes) || 0}
                </div>
            </div>
        `;
    }

    let selectedScheduledOutcode = 'ALL';

    function renderScheduledCollectibles(collectibles) {
        if (!Array.isArray(collectibles) || collectibles.length === 0) {
            return `
                <div class="placeholder-card" style="padding: 16px; margin-top: 14px; text-align: left;">
                    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #f4a261; margin-bottom: 6px;">
                        ⏳ Scheduled Caches (Next 2 Days)
                    </div>
                    <div style="font-size: 13px; color: #8d99ae;">
                        No scheduled Caches appearing in the next 2 days. Check back soon!
                    </div>
                </div>
            `;
        }

        const outcodes = [...new Set(
            collectibles
                .map(d => String(d.outcode || '').trim().toUpperCase())
                .filter(Boolean)
        )].sort((a, b) => a.localeCompare(b, 'en-GB', { numeric: true }));

        if (selectedScheduledOutcode !== 'ALL' && !outcodes.includes(selectedScheduledOutcode)) {
            selectedScheduledOutcode = 'ALL';
        }

        const filterDropdownHtml = outcodes.length > 0 ? `
            <select
                id="scheduled-outcode-filter"
                aria-label="Filter scheduled caches by postcode"
                style="
                    background: rgba(13, 27, 42, 0.9);
                    color: #e0e1dd;
                    border: 1px solid rgba(244, 162, 97, 0.45);
                    border-radius: 8px;
                    font-size: 11px;
                    font-weight: 700;
                    padding: 4px 8px;
                    cursor: pointer;
                "
            >
                <option value="ALL" ${selectedScheduledOutcode === 'ALL' ? 'selected' : ''}>All Postcodes (${collectibles.length})</option>
                ${outcodes.map(code => {
                    const count = collectibles.filter(d => String(d.outcode || '').trim().toUpperCase() === code).length;
                    return `<option value="${escapeHtml(code)}" ${selectedScheduledOutcode === code ? 'selected' : ''}>${escapeHtml(code)} (${count})</option>`;
                }).join('')}
            </select>
        ` : '';

        const now = new Date();
        const itemsHtml = collectibles.map(drop => {
            const icon = ITEM_ICONS[drop.item_key] || '📦';
            const isLiveNow = new Date(drop.starts_at) <= now && new Date(drop.ends_at) >= now;
            const hasCoords = Number.isFinite(Number(drop.lat)) && Number.isFinite(Number(drop.lng));
            const outcode = String(drop.outcode || '').trim().toUpperCase();
            const isHidden = selectedScheduledOutcode !== 'ALL' && outcode !== selectedScheduledOutcode;

            return `
                <div
                    class="scheduled-drop-card"
                    data-outcode="${escapeHtml(outcode)}"
                    ${hasCoords ? `data-lat="${Number(drop.lat)}" data-lng="${Number(drop.lng)}"` : ''}
                    style="
                        display: ${isHidden ? 'none' : 'block'};
                        padding: 12px;
                        background: rgba(255, 255, 255, 0.04);
                        border: 1px solid rgba(255, 255, 255, 0.08);
                        border-radius: 10px;
                        margin-top: 10px;
                        ${hasCoords ? 'cursor: pointer; transition: background 0.15s ease, border-color 0.15s ease;' : ''}
                    "
                >
                    <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                        <div style="font-size: 14px; font-weight: 700; color: #e0e1dd;">
                            ${icon} ${escapeHtml(drop.title)}
                        </div>
                        <div style="display: flex; align-items: center; gap: 6px;">
                            ${outcode
                                ? `<span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(56, 189, 248, 0.15); color: #38bdf8;">${escapeHtml(outcode)}</span>`
                                : ''}
                            ${isLiveNow
                                ? '<span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(74, 214, 109, 0.18); color: #4ad66d;">LIVE</span>'
                                : ''}
                        </div>
                    </div>
                    <div style="font-size: 12px; color: #f4a261; margin-top: 2px;">
                        🕒 ${formatTimeWindow(drop.starts_at, drop.ends_at)}
                    </div>
                    ${drop.description
                        ? `<div style="font-size: 12px; color: #a8b2d1; margin-top: 6px; line-height: 1.4;">${escapeHtml(drop.description)}</div>`
                        : ''}
                </div>
            `;
        }).join('');

        return `
            <div class="placeholder-card" style="padding: 18px; margin-top: 14px; text-align: left;">
                <div style="display: flex; justify-content: space-between; align-items: center; gap: 8px;">
                    <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #f4a261;">
                        ⏳ Scheduled Caches (Next 2 Days)
                    </span>
                    ${filterDropdownHtml}
                </div>
                ${itemsHtml}
            </div>
        `;
    }

    function bindScheduledCardClicks(container) {
        const filterSelect = container.querySelector('#scheduled-outcode-filter');
        if (filterSelect) {
            filterSelect.addEventListener('change', (e) => {
                selectedScheduledOutcode = e.target.value || 'ALL';
                container.querySelectorAll('.scheduled-drop-card').forEach(card => {
                    const cardOutcode = card.getAttribute('data-outcode') || '';
                    const show = selectedScheduledOutcode === 'ALL' || cardOutcode === selectedScheduledOutcode;
                    card.style.display = show ? 'block' : 'none';
                });
            });
        }

        container.querySelectorAll('.scheduled-drop-card[data-lat][data-lng]').forEach(card => {
            card.addEventListener('click', () => {
                const lat = Number(card.getAttribute('data-lat'));
                const lng = Number(card.getAttribute('data-lng'));

                if (window.TabRouter) {
                    window.TabRouter.switchTo('tab-map');
                }
                setTimeout(() => {
                    if (window.GameMap) {
                        window.GameMap.focusLocation(lat, lng, 16);
                    }
                }, 60);
            });
        });
    }


        async function fetchActiveTrails() {
        const CM = window.CollectibleManager;
        if (CM?.loadTrails && navigator.onLine) {
            await CM.loadTrails();
        }
        if (CM?.getTrailChestProgress) {
            return CM.getTrailChestProgress();
        }
        if (window.GameAPI?.getTrails) {
            const payload = await window.GameAPI.getTrails();
            const nowMs = Date.now();
            return (payload.trails || []).filter(
                t => Date.parse(t.starts_at) <= nowMs && Date.parse(t.ends_at) >= nowMs
            );
        }
        return [];
    }


    async function render() {
        const container = document.getElementById('bulletin-content');
        if (!container) return;

        container.innerHTML = `
            <div class="placeholder-card" style="text-align: center; padding: 32px 20px;">
                <div style="font-size: 28px; margin-bottom: 8px;">📡</div>
                <div style="font-size: 14px; color: #a8b2d1;">Loading Bristol dispatch...</div>
            </div>
        `;

        const [scheduledDrops, activeTrails] = await Promise.all([
            window.CollectibleManager?.getUpcomingScheduledCollectibles
                ? window.CollectibleManager.getUpcomingScheduledCollectibles(3)
                : Promise.resolve([]),
            fetchActiveTrails()
        ]);


        try {
            if (!window.GameAPI || typeof window.GameAPI.getTodayBulletin !== 'function') {
                throw new Error('GameAPI.getTodayBulletin is not available.');
            }

            const data = await window.GameAPI.getTodayBulletin();
            const title = data?.title || 'Bristol Explorer Bulletin';
            const dayBadge = data?.day_label || new Date().toLocaleDateString('en-GB', { weekday: 'long' });
            const bulletinHtml = data?.bulletin_html || '<p style="margin:0; color:#a8b2d1;">No special announcements today. Happy exploring!</p>';

            container.innerHTML = `
                <div class="placeholder-card" style="padding: 18px; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #4ad66d;">
                            📢 Daily Dispatch
                        </span>
                        <span style="font-size: 11px; color: #8d99ae;">${escapeHtml(dayBadge)}</span>
                    </div>
                    <div style="font-size: 17px; font-weight: 700; color: #e0e1dd; margin-bottom: 10px;">
                        ${escapeHtml(title)}
                    </div>
                    <div style="font-size: 13px; color: #cbd5e1; line-height: 1.5;">
                        ${bulletinHtml}
                    </div>
                </div>
                ${renderLeaderboardWinners(data)}
                ${renderActiveTrails(activeTrails)}
                ${renderScheduledCollectibles(scheduledDrops)}
                ${renderPollChart(data?.last_week_poll)}
            `;


            bindScheduledCardClicks(container);
        } catch (err) {
            console.warn('Bulletin load error:', err);
            const isOffline = !navigator.onLine;
            container.innerHTML = `
                <div class="placeholder-card" style="text-align: center; padding: 24px 20px;">
                    <div style="font-size: 32px; margin-bottom: 8px;">${isOffline ? '📡' : '⚠️'}</div>
                    <div style="font-size: 16px; font-weight: 700; color: #e0e1dd; margin-bottom: 6px;">
                        ${isOffline ? 'Offline Mode' : 'Dispatch Unavailable'}
                    </div>
                    <div style="font-size: 13px; color: #8d99ae;">
                        ${isOffline
                            ? "Reconnect to view today's Bristol dispatch and weekly poll charts."
                            : escapeHtml(err?.message || 'Could not load dispatch right now.')}
                    </div>
                </div>
                ${renderActiveTrails(activeTrails)}
                ${renderScheduledCollectibles(scheduledDrops)}
            `;

            bindScheduledCardClicks(container);
        }

    }


    return { render };
})();

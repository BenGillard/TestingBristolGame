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

    function renderScheduledCollectibles(collectibles) {
        if (!Array.isArray(collectibles) || collectibles.length === 0) {
            return `
                <div class="placeholder-card" style="padding: 16px; margin-top: 14px; text-align: left;">
                    <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #f4a261; margin-bottom: 6px;">
                        ⏳ Scheduled Collectibles (Next 3 Days)
                    </div>
                    <div style="font-size: 13px; color: #8d99ae;">
                        No scheduled collectibles appearing in the next 3 days. Check back soon!
                    </div>
                </div>
            `;
        }

        const now = new Date();
        const itemsHtml = collectibles.map(drop => {
            const icon = ITEM_ICONS[drop.item_key] || '📦';
            const isLiveNow = new Date(drop.starts_at) <= now && new Date(drop.ends_at) >= now;
            const hasCoords = Number.isFinite(Number(drop.lat)) && Number.isFinite(Number(drop.lng));

            return `
                <div
                    class="scheduled-drop-card"
                    ${hasCoords ? `data-lat="${drop.lat}" data-lng="${drop.lng}"` : ''}
                    style="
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
                            ${isLiveNow
                                ? '<span style="font-size: 10px; font-weight: 700; padding: 2px 7px; border-radius: 999px; background: rgba(74, 214, 109, 0.18); color: #4ad66d;">LIVE</span>'
                                : ''}
                            ${hasCoords
                                ? '<span style="font-size: 11px; color: #5bc0be; font-weight: 600;">Map ›</span>'
                                : ''}
                        </div>
                    </div>
                    <div style="font-size: 12px; color: #5bc0be; margin-top: 4px;">
                        📍 ${escapeHtml(drop.area_name || 'Across Bristol')}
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
                <div style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #f4a261;">
                    ⏳ Scheduled Collectibles (Next 3 Days)
                </div>
                ${itemsHtml}
            </div>
        `;
    }

    function bindScheduledCardClicks(container) {
        container.querySelectorAll('.scheduled-drop-card[data-lat][data-lng]').forEach(card => {
            card.addEventListener('click', () => {
                const lat = Number(card.getAttribute('data-lat'));
                const lng = Number(card.getAttribute('data-lng'));

                if (window.UserAccountService) {
                    window.UserAccountService.triggerHaptic(20);
                }
                if (window.TabRouter) {
                    window.TabRouter.switchTo('tab-map');
                }
                // Wait a tick for tab-map to become visible & invalidateSize() before centering
                setTimeout(() => {
                    if (window.GameMap) {
                        window.GameMap.focusLocation(lat, lng, 16);
                    }
                }, 60);
            });
        });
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

        const scheduledDrops = window.CollectibleManager?.getUpcomingScheduledCollectibles
            ? await window.CollectibleManager.getUpcomingScheduledCollectibles(3)
            : [];

        try {
            if (!window.GameAPI || typeof window.GameAPI.getTodayBulletin !== 'function') {
                throw new Error('GameAPI.getTodayBulletin is not available.');
            }

            const data = await window.GameAPI.getTodayBulletin();
            const title = data?.title || 'Bristol Explorer Bulletin';
            const bulletinHtml = data?.bulletin_html || '<p style="margin:0; color:#a8b2d1;">No special announcements today. Happy exploring!</p>';

            container.innerHTML = `
                <div class="placeholder-card" style="padding: 18px; text-align: left;">
                    <div style="display: flex; justify-content: space-between; align-items: center; margin-bottom: 8px;">
                        <span style="font-size: 11px; font-weight: 700; text-transform: uppercase; letter-spacing: 0.06em; color: #4ad66d;">
                            📢 Daily Dispatch
                        </span>
                        <span style="font-size: 11px; color: #8d99ae;">${escapeHtml(data?.active_date || '')}</span>
                    </div>
                    <div style="font-size: 17px; font-weight: 700; color: #e0e1dd; margin-bottom: 10px;">
                        ${escapeHtml(title)}
                    </div>
                    <div style="font-size: 13px; color: #cbd5e1; line-height: 1.5;">
                        ${bulletinHtml}
                    </div>
                </div>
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
                ${renderScheduledCollectibles(scheduledDrops)}
            `;
            bindScheduledCardClicks(container);
        }

    }


    return { render };
})();

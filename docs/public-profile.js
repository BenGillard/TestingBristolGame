window.PublicProfileUI = (function () {
    function escapeHtml(str) {
        return String(str ?? '')
            .replace(/&/g, '&amp;')
            .replace(/</g, '&lt;')
            .replace(/>/g, '&gt;')
            .replace(/"/g, '&quot;');
    }

    function buildShareUrl(username, badgeId = null) {
        const url = new URL(window.location.origin + window.location.pathname);
        url.searchParams.set('player', username);
        if (badgeId) url.searchParams.set('badge', badgeId);
        return url.toString();
    }

    async function copyOrShare({ title, text, url }) {
        if (navigator.share) {
            try {
                await navigator.share({ title, text, url });
                return 'Shared!';
            } catch (err) {
                if (err.name === 'AbortError') return null;
            }
        }
        try {
            await navigator.clipboard.writeText(url);
            return 'Link copied to clipboard!';
        } catch {
            prompt('Copy this link to share:', url);
            return null;
        }
    }

    async function getLocalSummaryData() {
        const profile = await window.UserAccountService.getProfile();
        const stats = window.BadgesUI ? window.BadgesUI.getStats() : {};
        const unlocked = window.BadgesUI ? window.BadgesUI.getUnlockedIds() : [];
        const xp = window.CollectibleManager?.getXp?.() ?? 0;
        const level = window.CollectibleManager?.calculateLevel?.(xp) ?? 1;

        return {
            username: profile.username || 'BristolExplorer123',
            avatar: profile.avatar || '🧭',
            avatar_type: profile.avatarType || 'emoji',
            outcode: profile.outcode || 'Visitor',
            is_resident: Boolean(profile.isResident),
            xp,
            level,
            total_discovered: stats.totalClaimed || 0,
            recipes_discovered: stats.discoveredCount || 0,
            trails_completed: stats.trailsCompleted || 0,
            unlocked_badges: unlocked,
            isSelf: true
        };
    }


    async function openPlayerSummary(username, highlightBadgeId = null) {
        const backdrop = document.getElementById('app-modal-backdrop');
        const sheet = document.getElementById('app-modal-sheet');
        if (!backdrop || !sheet) return;

        const ownProfile = await window.UserAccountService.getProfile();
        const isSelf = !username || username.toLowerCase() === (ownProfile.username || '').toLowerCase();

        sheet.innerHTML = `
            <div class="modal-header">
                <h3>Explorer Summary</h3>
                <button class="modal-close-btn" id="modal-close-x" aria-label="Close">✕</button>
            </div>
            <div class="modal-body" style="text-align: center; padding: 32px 16px;">
                <p class="field-hint">Loading explorer profile...</p>
            </div>
        `;
        backdrop.classList.add('open');
        document.getElementById('modal-close-x')?.addEventListener('click', window.OverlaysUI.closeModal);

        let player = null;
        if (isSelf) {
            player = await getLocalSummaryData();
        } else if (window.GameAPI) {
            try {
                player = await window.GameAPI.getPublicProfile(username);
            } catch (err) {
                console.warn('Failed to load public profile:', err.message);
            }
        }

        if (!player) {
            sheet.innerHTML = `
                <div class="modal-header">
                    <h3>Explorer Summary</h3>
                    <button class="modal-close-btn" id="modal-close-x" aria-label="Close">✕</button>
                </div>
                <div class="modal-body" style="text-align: center; padding: 28px 16px;">
                    <p style="margin-bottom: 14px;">Could not load profile for <strong>${escapeHtml(username)}</strong>.</p>
                    <p class="field-hint">They may be playing offline as a Visitor or have changed their username.</p>
                </div>
            `;
            document.getElementById('modal-close-x')?.addEventListener('click', window.OverlaysUI.closeModal);
            return;
        }

        const allBadges = window.BadgesUI ? window.BadgesUI.getBadges() : [];
        const unlockedSet = new Set(player.unlocked_badges || []);
        const unlockedBadges = allBadges.filter(b => unlockedSet.has(b.id));
        const highlightedBadge = highlightBadgeId ? allBadges.find(b => b.id === highlightBadgeId) : null;

        const isImg = player.avatar_type === 'image' || String(player.avatar || '').startsWith('data:image/');
        const avatarHtml = isImg
            ? `<img src="${player.avatar}" alt="" style="width: 64px; height: 64px; border-radius: 50%; object-fit: cover; border: 2px solid #ffb703;" />`
            : `<div style="font-size: 46px; line-height: 1;">${escapeHtml(player.avatar)}</div>`;

        sheet.innerHTML = `
            <div class="modal-header">
                <h3>${isSelf ? 'My Explorer Profile Summary' : 'Explorer Summary'}</h3>
                <button class="modal-close-btn" id="modal-close-x" aria-label="Close">✕</button>
            </div>

            <div class="modal-body">
                ${highlightedBadge ? `
                    <div style="
                        background: rgba(255, 183, 3, 0.14); border: 1px solid #ffb703;
                        border-radius: 12px; padding: 12px; margin-bottom: 14px;
                        display: flex; align-items: center; gap: 12px;
                    ">
                        <div style="font-size: 32px;">${unlockedSet.has(highlightedBadge.id) ? highlightedBadge.icon : '🔒'}</div>
                        <div>
                            <div style="font-size: 11px; font-weight: 700; color: #ffb703; text-transform: uppercase;">
                                Featured Badge
                            </div>
                            <div style="font-weight: 700; font-size: 15px;">${escapeHtml(highlightedBadge.title)}</div>
                            <div class="field-hint" style="font-size: 12px;">${escapeHtml(highlightedBadge.desc)}</div>
                        </div>
                    </div>
                ` : ''}

                
                <div style="display: flex; align-items: center; gap: 14px; margin-bottom: 14px;">
                    ${avatarHtml}
                    <div style="flex: 1; min-width: 0;">
                        <div style="font-size: 19px; font-weight: 700; word-break: break-word;">
                            ${escapeHtml(player.username)}
                        </div>
                        <div class="field-hint" style="margin-top: 2px;">
                            📍 ${escapeHtml(player.outcode)} • ${player.is_resident ? 'BS Resident' : 'Visitor'}
                        </div>
                        <span class="lvl-pill">Lvl ${player.level || 1}</span>
                    </div>
                </div>

                <!-- Share Button -->
                <button type="button" id="share-profile-summary-btn" class="upload-photo-btn" style="width: 100%; justify-content: center; margin-bottom: 6px;">
                    🔗 Share ${isSelf ? 'My ' : ''}Profile Link
                </button>
                <div id="share-summary-feedback" class="modal-feedback" style="margin-bottom: 10px;"></div>

                <!-- Stats Strip -->
                <div style="display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; margin-bottom: 16px;">
                    <div style="background: rgba(255,255,255,0.06); border-radius: 10px; padding: 10px 6px; text-align: center;">
                        <div style="font-size: 18px; font-weight: 700; color: #ffb703;">${Number(player.total_discovered || 0).toLocaleString()}</div>
                        <div class="field-hint" style="font-size: 11px;">Caches Found</div>
                    </div>
                    <div style="background: rgba(255,255,255,0.06); border-radius: 10px; padding: 10px 6px; text-align: center;">
                        <div style="font-size: 18px; font-weight: 700; color: #2ec4b6;">${unlockedBadges.length}/${allBadges.length}</div>
                        <div class="field-hint" style="font-size: 11px;">Badges</div>
                    </div>
                    <div style="background: rgba(255,255,255,0.06); border-radius: 10px; padding: 10px 6px; text-align: center;">
                        <div style="font-size: 18px; font-weight: 700; color: #00b4d8;">${Number(player.recipes_discovered || 0)}</div>
                        <div class="field-hint" style="font-size: 11px;">Recipes Discovered</div>
                    </div>
                </div>

                <!-- Unlocked Badges Grid -->
                <div class="settings-group-title" style="margin-bottom: 8px;">
                    Unlocked Badges (${unlockedBadges.length})
                </div>

                ${unlockedBadges.length === 0 ? `
                    <p class="field-hint" style="text-align: center; padding: 16px 0;">No badges unlocked yet.</p>
                ` : `
                    <div class="inv-grid">
                        ${unlockedBadges.map(b => `
                            <div class="inv-box discovered-box" style="${b.id === highlightBadgeId ? 'border: 2px solid #ffb703;' : ''}">
                                <div class="inv-icon">${b.icon}</div>
                                <div class="inv-name">${escapeHtml(b.title)}</div>
                                <div class="field-hint" style="font-size: 11px; margin-top: 4px;">${escapeHtml(b.desc)}</div>
                            </div>
                        `).join('')}
                    </div>
                `}
            </div>
        `;

        document.getElementById('modal-close-x')?.addEventListener('click', window.OverlaysUI.closeModal);

        document.getElementById('share-profile-summary-btn')?.addEventListener('click', async () => {
            const feedback = document.getElementById('share-summary-feedback');
            const url = buildShareUrl(player.username, highlightBadgeId);
            const res = await copyOrShare({
                title: `${player.username} — Bristol Explorer`,
                text: `Check out ${player.username}'s Bristol Explorer stats!`,
                url
                });
            if (res && feedback) {
              feedback.style.color = '#4ad66d';
              feedback.textContent = res;
              setTimeout(() => { feedback.textContent = ''; }, 2500);
            }
        });
    }

        async function shareBadge(badgeId) {
        const profile = await window.UserAccountService.getProfile();
        const allBadges = window.BadgesUI ? window.BadgesUI.getBadges() : [];
        const badge = allBadges.find(b => b.id === badgeId);
        if (!badge) return;
        const url = buildShareUrl(profile.username || 'BristolExplorer123', badge.id);
        return copyOrShare({
            title: `Unlocked: ${badge.title} (${badge.icon})`,
            text: `I unlocked the "${badge.title}" badge in Bristol Explorer!`,
            url
        });
        }

        // Auto-open shared profile/badge links (?player=...&badge=...)
        window.addEventListener('DOMContentLoaded', () => {
            const params = new URLSearchParams(window.location.search);
            const sharedPlayer = params.get('player');
            const sharedBadge = params.get('badge');
        if (sharedPlayer) {
            setTimeout(() => {
            openPlayerSummary(sharedPlayer, sharedBadge);
            }, 350);
        }
        });

        return { openPlayerSummary, shareBadge };
        
    })();
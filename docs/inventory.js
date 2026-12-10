window.InventoryUI = (function() {
    // Holds up to two item_keys (1st Gen, 2nd Gen, or any future ingredient from forge_recipes)
    let forgeSlots = [null, null];
    let forgeMessage = "Tap two resources below to experiment.";
    let forgeStatusType = "neutral"; // "neutral" | "success" | "fail"

    // Convert generation numbers (1, 2, 3, 4...) into ordinal labels for headers and badges
    function ordinalGen(gen) {
        if (gen === 1) return "1st";
        if (gen === 2) return "2nd";
        if (gen === 3) return "3rd";
        return `${gen}th`;
    }

    // Place any forgeable item (1st Gen or unlocked 2nd+ Gen ingredient) into the next available Forge slot
    function addToForge(resourceKey) {
        const CM = window.CollectibleManager;
        if (!CM) return;

        const available = CM.getItemCount(resourceKey);
        const alreadyInForge = forgeSlots.filter(s => s === resourceKey).length;
        const def = CM.getDefinition(resourceKey);

        if (available <= alreadyInForge) {
            forgeMessage = `Not enough ${def.name} left to add!`;
            forgeStatusType = "fail";
            render();
            return;
        }

        if (forgeSlots[0] === null) {
            forgeSlots[0] = resourceKey;
        } else if (forgeSlots[1] === null) {
            forgeSlots[1] = resourceKey;
        } else {
            // Replace oldest slot if both are full
            forgeSlots = [forgeSlots[1], resourceKey];
        }

        forgeMessage = "Ready to combine!";
        forgeStatusType = "neutral";
        render();
    }

    function clearSlot(index) {
        forgeSlots[index] = null;
        forgeMessage = "Tap two resources below to experiment.";
        forgeStatusType = "neutral";
        render();
    }

    // Match the two slotted items against all dynamic recipes loaded from Supabase forge_recipes
    async function attemptCombine() {
        const CM = window.CollectibleManager;
        if (!CM || !forgeSlots[0] || !forgeSlots[1]) return;

        const costMap = {};
        forgeSlots.forEach(key => {
            costMap[key] = (costMap[key] || 0) + 1;
        });

        // Order of ingredients in the Forge does not matter
        const sortedAttempt = [...forgeSlots].sort();
        const recipes = CM.getNormalizedRecipes();
        const match = recipes.find(recipe => {
            if (recipe.ingredients.length !== 2) return false;
            const sortedRecipe = [...recipe.ingredients].sort();
            return sortedRecipe[0] === sortedAttempt[0] && sortedRecipe[1] === sortedAttempt[1];
        });

        if (match) {
            // Check local balance first for instant feedback across Gen 1 and Gen 2+ stock
            const hasEnough = Object.entries(costMap).every(([k, qty]) => CM.getItemCount(k) >= qty);
            if (!hasEnough) {
                forgeMessage = "Insufficient resources!";
                forgeStatusType = "fail";
                render();
                return;
            }

            const isNewDiscovery = !CM.getDiscovered().includes(match.id);

            if (window.GameAPI) {
                try {
                    await window.GameAPI.craftForgeItem(match.id);
                    CM.consumeResources(costMap);
                    CM.addCraftedItem(match.id);
                } catch (err) {
                    forgeMessage = err.message || "Insufficient ingredients.";
                    forgeStatusType = "fail";
                    render();
                    return;
                }
            } else {
                CM.consumeResources(costMap);
                CM.addCraftedItem(match.id);
            }

            forgeMessage = isNewDiscovery
                ? `✨ New Discovery! You created ${match.icon} ${match.name}!`
                : `Created +1 ${match.icon} ${match.name}!`;
            forgeStatusType = "success";
            forgeSlots = [null, null];
        } else {
            forgeMessage = "Nothing happened... try a different combination!";
            forgeStatusType = "fail";
            forgeSlots = [null, null];
        }

        render();
    }

    // Helper function for trail chest countdowns, e.g. "2d 3h left" or "Expired"
       function formatTimeRemaining(endsAtIso) {
        const diffMs = Date.parse(endsAtIso) - Date.now();
        if (!Number.isFinite(diffMs) || diffMs <= 0) return "Expired";

        const totalMinutes = Math.floor(diffMs / 60000);
        const days = Math.floor(totalMinutes / (60 * 24));
        const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
        const mins = totalMinutes % 60;

        if (days > 0) return `${days}d ${hours}h left`;
        if (hours > 0) return `${hours}h ${mins}m left`;
        return `${mins}m left`;
    }


    function render() {
        const CM = window.CollectibleManager;
        const container = document.getElementById('inventory-content');
        if (!container || !CM) return;

        // Pull live catalog definitions and recipes from CollectibleManager
        const definitions = CM.getCatalogDefinitions();
        const recipes = CM.getNormalizedRecipes();
        const forgeableKeys = CM.getForgeableKeys();
        const discovered = CM.getDiscovered();

        // Map result item_key -> recipe object for quick corner-badge lookups
        const recipeByResult = new Map(recipes.map(r => [r.id, r]));

        const slot0Def = forgeSlots[0] ? CM.getDefinition(forgeSlots[0]) : null;
        const slot1Def = forgeSlots[1] ? CM.getDefinition(forgeSlots[1]) : null;
        const canCombine = Boolean(forgeSlots[0] && forgeSlots[1]);

        // Dynamically detect all standard generations present in collectible_definitions (1, 2, 3, 4...)
        const standardDefs = definitions.filter(d => d.category !== 'unique' && Number.isFinite(Number(d.generation)));
        const generations = [...new Set(standardDefs.map(d => Number(d.generation)))].sort((a, b) => a - b);

        // Filter special/event collectibles marked category === 'unique'
        const uniqueDefs = definitions.filter(d => d.category === 'unique');

        // Build one inventory grid section per generation dynamically
        const generationSectionsHtml = generations.map(gen => {
            const items = standardDefs.filter(d => Number(d.generation) === gen);
            const tagLabel = ordinalGen(gen);

            // 1st Generation resources are always visible and tappable for the Forge
            if (gen === 1) {
                return `
                    <h3 class="inv-section-title">1st Generation Collectibles</h3>
                    <div class="inv-grid">
                        ${items.map(def => {
                            const count = CM.getItemCount(def.item_key);
                            return `
                                <button class="inv-box forgeable-box ${count === 0 ? 'empty-stock' : ''}" data-forge-item="${def.item_key}">
                                    <span class="gen-tag gen-1">${tagLabel}</span>
                                    <div class="inv-icon">${def.icon}</div>
                                    <div class="inv-name">${def.name}</div>
                                    <div class="inv-qty">x${count}</div>
                                </button>
                            `;
                        }).join('')}
                    </div>
                `;
            }

            // 2nd, 3rd, and future crafted generations start hidden until discovered in the Forge
            const unlockedCount = items.filter(d => discovered.includes(d.item_key)).length;

            return `
                <h3 class="inv-section-title">${tagLabel} Generation Collectibles (${unlockedCount}/${items.length} Discovered)</h3>
                <div class="inv-grid">
                    ${items.map(def => {
                        const isUnlocked = discovered.includes(def.item_key);
                        const count = CM.getItemCount(def.item_key);
                        const recipe = recipeByResult.get(def.item_key);
                        // Make unlocked items tappable if they are used as an ingredient in a higher-tier recipe
                        const canUseInForge = isUnlocked && forgeableKeys.has(def.item_key);

                        const ingIcons = (isUnlocked && recipe)
                            ? recipe.ingredients.map(k => CM.getDefinition(k).icon).join('+')
                            : '';
                        const ingTitle = (isUnlocked && recipe)
                            ? recipe.ingredients.map(k => CM.getDefinition(k).name).join(' + ')
                            : '';

                        const innerHtml = `
                            <span class="gen-tag gen-${gen}">${tagLabel}</span>
                            ${ingIcons ? `<span class="recipe-icons-corner" title="Recipe: ${ingTitle}">${ingIcons}</span>` : ''}
                            <div class="inv-icon">${isUnlocked ? def.icon : '❓'}</div>
                            <div class="inv-name">${isUnlocked ? def.name : 'Unknown'}</div>
                            <div class="inv-qty">${isUnlocked ? `x${count}` : '---'}</div>
                        `;

                        if (canUseInForge) {
                            return `
                                <button class="inv-box discovered-box forgeable-box ${count === 0 ? 'empty-stock' : ''}" data-forge-item="${def.item_key}">
                                    ${innerHtml}
                                </button>
                            `;
                        }

                        return `
                            <div class="inv-box ${isUnlocked ? 'discovered-box' : 'unknown-box'}">
                                ${innerHtml}
                            </div>
                        `;
                    }).join('')}
                </div>
            `;
        }).join('');

        // Build Unique Collectibles section (only rendered if at least one unique item exists in the catalog)
        const uniqueSectionHtml = uniqueDefs.length > 0 ? `
            <h3 class="inv-section-title">Unique Collectibles (${uniqueDefs.filter(d => CM.getItemCount(d.item_key) > 0).length}/${uniqueDefs.length} Found)</h3>
            <div class="inv-grid">
                ${uniqueDefs.map(def => {
                    const count = CM.getItemCount(def.item_key);
                    const isOwned = count > 0;
                    return `
                        <div class="inv-box ${isOwned ? 'discovered-box unique-box' : 'unknown-box'}"
                             title="${isOwned ? (def.description || def.name) : 'Find special Bristol events to unlock'}">
                            <span class="gen-tag gen-unique">Unique</span>
                            <div class="inv-icon">${isOwned ? def.icon : '🔒'}</div>
                            <div class="inv-name">${isOwned ? def.name : 'Undiscovered'}</div>
                            <div class="inv-qty">${isOwned ? `x${count}` : '---'}</div>
                        </div>
                    `;
                }).join('')}
            </div>
        ` : '';

        // Build Trail Chests section (only rendered if at least one trail chest exists in the catalog)
        const trailChests = CM.getTrailChestProgress ? CM.getTrailChestProgress() : [];

        const trailChestsHtml = trailChests.length > 0 ? `
            <h3 class="inv-section-title">Trail Chests</h3>
            <div style="display: flex; flex-direction: column; gap: 10px; margin-bottom: 16px;">
                ${trailChests.map(t => {
                    const pct = t.totalKeys > 0 ? Math.min(100, Math.round((t.foundKeys / t.totalKeys) * 100)) : 0;
                    const rewardDef = CM.getDefinition(t.reward_item_key);
                    const timeLeftText = formatTimeRemaining(t.ends_at);
                    const isUrgent = (Date.parse(t.ends_at) - Date.now()) < 48 * 60 * 60 * 1000;

                    return `
                        <div class="inv-box" style="text-align: left; padding: 12px; display: flex; flex-direction: column; gap: 8px;">
                            <div style="display: flex; justify-content: space-between; align-items: flex-start; gap: 8px;">
                                <div>
                                    <div style="font-weight: 700; font-size: 14px; color: #fff;">${t.chest_icon} ${t.chest_name}</div>
                                    <div style="font-size: 11px; color: #94a3b8; margin-top: 2px;">
                                        ${t.title} • 
                                        <span data-trail-countdown="${t.ends_at}" style="color: ${isUrgent ? '#f87171' : '#38bdf8'}; font-weight: 600;">
                                            ⏳ ${timeLeftText}
                                        </span>
                                    </div>
                                </div>
                                <div style="font-size: 12px; font-weight: 700; color: #ffb703; white-space: nowrap;">
                                    🗝️ ${t.foundKeys} / ${t.totalKeys}
                                </div>
                            </div>

                            <div style="width: 100%; height: 6px; background: rgba(255,255,255,0.12); border-radius: 999px; overflow: hidden;">
                                <div style="width: ${pct}%; height: 100%; background: ${t.isComplete ? '#2ec4b6' : '#ffb703'}; transition: width 0.3s ease;"></div>
                            </div>

                            ${t.nextHint && !t.isComplete ? `
                                <div style="font-size: 11px; color: #cbd5e1; font-style: italic;">
                                    Clue: "${t.nextHint}"
                                </div>
                            ` : ''}

                            ${t.mode === 'immediate' && !t.isComplete && Number.isFinite(t.nextLat) && Number.isFinite(t.nextLng) ? `
                                <button
                                    type="button"
                                    data-focus-trail-lat="${t.nextLat}"
                                    data-focus-trail-lng="${t.nextLng}"
                                    style="
                                        align-self: flex-start;
                                        padding: 6px 12px;
                                        border-radius: 8px;
                                        font-size: 12px;
                                        font-weight: 700;
                                        cursor: pointer;
                                        border: 1px solid rgba(56, 189, 248, 0.45);
                                        background: rgba(56, 189, 248, 0.14);
                                        color: #38bdf8;
                                    "
                                >📍 Focus on Map</button>
                            ` : ''}


                            ${t.isOpened ? `
                                <div style="font-size: 12px; font-weight: 700; color: #2ec4b6;">
                                    ✅ Opened! Rewarded ${rewardDef.icon} ${rewardDef.name}
                                </div>
                            ` : t.isComplete ? `
                                <button type="button" class="forge-combine-btn" data-open-chest="${t.id}" style="margin-top: 2px;">
                                    Unlock Chest (${rewardDef.icon} ${rewardDef.name})
                                </button>
                            ` : ''}
                        </div>
                    `;
                }).join('')}
            </div>
        ` : '';

                const completedTrails = CM.getCompletedTrailHistory ? CM.getCompletedTrailHistory() : [];

        const completedTrailsHtml = completedTrails.length > 0 ? `
            <h3 class="inv-section-title">Completed Trails (${completedTrails.length})</h3>
            <div style="display: flex; flex-direction: column; gap: 8px; margin-bottom: 16px;">
                ${completedTrails.map(t => {
                    const rewardDef = CM.getDefinition(t.reward_item_key);
                    return `
                        <div class="inv-box" style="text-align: left; padding: 10px 12px; display: flex; justify-content: space-between; align-items: center; gap: 10px; border-color: rgba(46, 196, 182, 0.35);">
                            <div style="min-width: 0;">
                                <div style="font-weight: 700; font-size: 13px; color: #e0e1dd;">
                                    ✅ ${t.chest_icon} ${t.chest_name}
                                </div>
                                <div style="font-size: 11px; color: #94a3b8; white-space: nowrap; overflow: hidden; text-overflow: ellipsis;">
                                    ${t.title} • ${t.totalKeys}/${t.totalKeys} Keys
                                </div>
                            </div>
                            <div style="font-size: 12px; font-weight: 700; color: #2ec4b6; white-space: nowrap;">
                                ${rewardDef.icon} ${rewardDef.name}
                            </div>
                        </div>
                    `;
                }).join('')}
            </div>
        ` : '';

        container.innerHTML = `
            <!-- Pinned Forge Box -->
            <div class="forge-sticky-wrapper">
                <div class="forge-card">
                    <div class="forge-header">
                        <span class="forge-title">🔥 Discovery Forge</span>
                        <span class="forge-hint">Combine Collectibles</span>
                    </div>

                    <div class="forge-slots-row">
                        <button class="forge-slot ${slot0Def ? 'filled' : ''}" data-slot="0" title="Tap to clear">
                            ${slot0Def
                                ? `<span class="slot-icon">${slot0Def.icon}</span><span class="slot-name">${slot0Def.name}</span>`
                                : `<span class="slot-empty">+ Slot 1</span>`}
                        </button>

                        <span class="forge-plus">+</span>

                        <button class="forge-slot ${slot1Def ? 'filled' : ''}" data-slot="1" title="Tap to clear">
                            ${slot1Def
                                ? `<span class="slot-icon">${slot1Def.icon}</span><span class="slot-name">${slot1Def.name}</span>`
                                : `<span class="slot-empty">+ Slot 2</span>`}
                        </button>

                        <span class="forge-plus">=</span>

                        <div class="forge-result-preview">❓</div>
                    </div>

                    <div class="forge-feedback ${forgeStatusType}">${forgeMessage}</div>

                    <button class="forge-combine-btn" id="btn-forge-combine" ${!canCombine ? 'disabled' : ''}>
                        Combine Resources
                    </button>
                </div>
            </div>

            ${generationSectionsHtml}
            ${uniqueSectionHtml}
            ${trailChestsHtml}
            ${completedTrailsHtml}
        `;

        bindEvents();
    }

    function bindEvents() {
        document.querySelectorAll('.forge-slot').forEach(btn => {
            btn.addEventListener('click', () => {
                const idx = Number(btn.dataset.slot);
                if (forgeSlots[idx]) clearSlot(idx);
            });
        });

        const combineBtn = document.getElementById('btn-forge-combine');
        if (combineBtn && !combineBtn.disabled) {
            combineBtn.addEventListener('click', async () => {
                combineBtn.disabled = true;
                await attemptCombine();
            });
        }

        // Bind click handlers for all 1st Gen and unlocked ingredient cards
        document.querySelectorAll('.forgeable-box').forEach(btn => {
            btn.addEventListener('click', () => {
                addToForge(btn.dataset.forgeItem);
            });
        });

        document.querySelectorAll('[data-open-chest]').forEach(btn => {
            btn.addEventListener('click', () => {
        const reward = window.CollectibleManager.openTrailChest(btn.dataset.openChest);
        if (reward) {
            forgeMessage = `🎉 Chest Unlocked! You received ${reward.icon} ${reward.name}!`;
            forgeStatusType = 'success';
            render();
        }
        });
        });

        // click handlers for trail chest "Focus on Map" buttons
        document.querySelectorAll('[data-focus-trail-lat]').forEach(btn => {
            btn.addEventListener('click', () => {
                const lat = Number(btn.getAttribute('data-focus-trail-lat'));
                const lng = Number(btn.getAttribute('data-focus-trail-lng'));

                if (window.TabRouter) {
                    window.TabRouter.switchTo('tab-map');
                }
                if (window.GameMap && typeof window.GameMap.focusLocation === 'function') {
                    window.GameMap.focusLocation(lat, lng, 17);
                }
            });
        });

    }

    // Re-render automatically if cloud inventory or catalog finishes loading while the tab is open
    const rerenderIfOpen = () => {
        const modal = document.getElementById('inventory-content');
        if (modal && modal.offsetParent !== null) render();
    };

    window.addEventListener('inventorySynced', rerenderIfOpen);
    window.addEventListener('catalogLoaded', rerenderIfOpen);

    // Update trail chest countdowns every 30 seconds while the inventory tab is open
    setInterval(() => {
        const modal = document.getElementById('inventory-content');
        if (!modal || modal.offsetParent === null) return;

        modal.querySelectorAll('[data-trail-countdown]').forEach(el => {
            const endsAt = el.getAttribute('data-trail-countdown');
            const isUrgent = (Date.parse(endsAt) - Date.now()) < 48 * 60 * 60 * 1000;
            el.style.color = isUrgent ? '#f87171' : '#38bdf8';
            el.textContent = `⏳ ${formatTimeRemaining(endsAt)}`;
        });
    }, 30000);


    return { render };
})();


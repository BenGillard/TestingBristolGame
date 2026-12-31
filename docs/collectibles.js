window.CollectibleManager = (function() {
    const STORAGE_KEY = "bristol_game_save_v2";
    const PLAYER_SALT_KEY = "bristol_player_seed_salt";

    // Spatial Grid Constants (~200m x 200m cells at Bristol's latitude ~51.45°N)
    const CELL_LAT_DEG = 0.0018; // ~200m North-South
    const CELL_LNG_DEG = 0.0029; // ~200m East-West
    const SPAWN_CHANCE_PER_CELL = 0.85; // Tune density: 0.85 ≈ ~25,000 spawns across Bristol
    const MAX_SPAWNS_PER_CELL = 2;

    // Offline / initial boot fallback catalog (overridden automatically by Supabase collectible_definitions)
    const FALLBACK_DEFINITIONS = [
        { item_key: "stone",  name: "Stone",       icon: "🪨", generation: 1, category: "standard", base_value: 1, sort_order: 10 },
        { item_key: "wood",   name: "Wood",        icon: "🪵", generation: 1, category: "standard", base_value: 1, sort_order: 20 },
        { item_key: "water",  name: "Water",       icon: "💧", generation: 1, category: "standard", base_value: 1, sort_order: 30 },
        { item_key: "metal",  name: "Metal",       icon: "⚙️", generation: 1, category: "standard", base_value: 1, sort_order: 40 },
        { item_key: "paper",  name: "Paper",       icon: "📜", generation: 2, category: "standard", base_value: 2, sort_order: 110 },
        { item_key: "clay",   name: "Clay",        icon: "🏺", generation: 2, category: "standard", base_value: 2, sort_order: 120 },
        { item_key: "sparks", name: "Sparks",      icon: "⚡", generation: 2, category: "standard", base_value: 2, sort_order: 130 },
        { item_key: "timber", name: "Hull Timber", icon: "⛵", generation: 2, category: "standard", base_value: 2, sort_order: 140 },
        { item_key: "cobble", name: "Cobble",      icon: "🧱", generation: 2, category: "standard", base_value: 2, sort_order: 150 },
        { item_key: "steam",  name: "Steam",       icon: "💨", generation: 2, category: "standard", base_value: 2, sort_order: 160 }
    ];

    // Offline / initial boot fallback recipes (overridden automatically by Supabase forge_recipes)
    const FALLBACK_RECIPES = [
        { result_item_key: "paper",  ingredient_1_key: "wood",  ingredient_1_qty: 1, ingredient_2_key: "water", ingredient_2_qty: 1 },
        { result_item_key: "clay",   ingredient_1_key: "stone", ingredient_1_qty: 1, ingredient_2_key: "water", ingredient_2_qty: 1 },
        { result_item_key: "sparks", ingredient_1_key: "stone", ingredient_1_qty: 1, ingredient_2_key: "metal", ingredient_2_qty: 1 },
        { result_item_key: "timber", ingredient_1_key: "wood",  ingredient_1_qty: 1, ingredient_2_key: "metal", ingredient_2_qty: 1 },
        { result_item_key: "cobble", ingredient_1_key: "stone", ingredient_1_qty: 1, ingredient_2_key: "wood",  ingredient_2_qty: 1 },
        { result_item_key: "steam",  ingredient_1_key: "water", ingredient_1_qty: 1, ingredient_2_key: "metal", ingredient_2_qty: 1 }
    ];

    const GEN1_COLORS = {
        stone: "#94a3b8",
        wood:  "#d97706",
        water: "#38bdf8",
        metal: "#e2e8f0"
    };

    let CATALOG_DEFS = [...FALLBACK_DEFINITIONS];
    let CATALOG_RECIPES = [...FALLBACK_RECIPES];

    // Kept for backward compatibility with map marker rendering in game.js
    const RESOURCE_STYLES = {
        stone: { label: "Stone", icon: "🪨", color: "#94a3b8" },
        wood:  { label: "Wood",  icon: "🪵", color: "#d97706" },
        water: { label: "Water", icon: "💧", color: "#38bdf8" },
        metal: { label: "Metal", icon: "⚙️", color: "#e2e8f0" },
        paper: { label: "Paper", icon: "📜", color: "#f4a261" }
        };

    // Keep RESOURCE_STYLES in sync if Gen 1 names/icons are updated in Supabase
    function rebuildStyleMap() {
        CATALOG_DEFS.filter(d => d.generation === 1).forEach(def => {
            RESOURCE_STYLES[def.item_key] = {
                label: def.name,
                icon: def.icon,
                color: GEN1_COLORS[def.item_key] || "#94a3b8"
            };
        });
    }

    // Fetch master item definitions and forge recipes from Supabase (with offline cache fallback)
    async function loadCatalog(forceRefresh = false) {
        try {
            let payload = null;
            if (window.GameAPI && typeof window.GameAPI.getCollectibleCatalog === 'function') {
                payload = await window.GameAPI.getCollectibleCatalog(forceRefresh);
            } else if (typeof sb !== 'undefined') {
                const [dRes, rRes] = await Promise.all([
                    sb.from('collectible_definitions').select('*').order('sort_order', { ascending: true }),
                    sb.from('forge_recipes').select('*')
                ]);
                payload = { definitions: dRes.data || [], recipes: rRes.data || [] };
            }

            if (payload?.definitions?.length > 0) {
                CATALOG_DEFS = payload.definitions;
                rebuildStyleMap();
            }
            if (payload?.recipes?.length > 0) {
                CATALOG_RECIPES = payload.recipes;
            }
            window.dispatchEvent(new Event('catalogLoaded'));
        } catch (err) {
            console.warn('Using fallback collectible catalog:', err.message);
        }
    }

    // Look up metadata (name, icon, generation, category, base_value) for any item_key
    function getDefinition(itemKey) {
        return CATALOG_DEFS.find(d => d.item_key === itemKey)
            || { item_key: itemKey, name: itemKey, icon: "❓", generation: null, category: "standard", base_value: 1 };
    }

    // Normalize DB recipe rows into UI-friendly objects for the Discovery Forge
    function getNormalizedRecipes() {
        return CATALOG_RECIPES.map(r => {
            const def = getDefinition(r.result_item_key);
            const ingredients = [];
            const costMap = {};

            for (let i = 0; i < (r.ingredient_1_qty || 1); i++) ingredients.push(r.ingredient_1_key);
            costMap[r.ingredient_1_key] = (costMap[r.ingredient_1_key] || 0) + (r.ingredient_1_qty || 1);

            if (r.ingredient_2_key) {
                for (let i = 0; i < (r.ingredient_2_qty || 1); i++) ingredients.push(r.ingredient_2_key);
                costMap[r.ingredient_2_key] = (costMap[r.ingredient_2_key] || 0) + (r.ingredient_2_qty || 1);
            }

            return {
                id: r.result_item_key,
                name: def.name,
                icon: def.icon,
                generation: def.generation || 2,
                ingredients,
                costMap
            };
        });
    }

    // Return a Set of all item_keys that can be placed into a Forge slot (any ingredient used in any recipe)
    function getForgeableKeys() {
        const keys = new Set();
        CATALOG_RECIPES.forEach(r => {
            if (r.ingredient_1_key) keys.add(r.ingredient_1_key);
            if (r.ingredient_2_key) keys.add(r.ingredient_2_key);
        });
        return keys;
    }

    const GLOBAL_COLLECTIBLES = [];
    let SCHEDULED_COLLECTIBLES = [];

    let TRAILS = [];
    let TRAIL_NODES = [];

    async function loadTrails(forceRefresh = false) {
        try {
            if (window.GameAPI && typeof window.GameAPI.getTrails === 'function') {
                const payload = await window.GameAPI.getTrails(forceRefresh);
                TRAILS = payload.trails || [];
                TRAIL_NODES = payload.nodes || [];
                window.dispatchEvent(new Event('osmCollectiblesLoaded'));
            }
        } catch (err) {
            console.warn('Failed to load trails:', err.message);
        }
    }

    function getActiveTrails(now = new Date()) {
        const nowMs = now.getTime();
        return TRAILS.filter(t => Date.parse(t.starts_at) <= nowMs && Date.parse(t.ends_at) >= nowMs);
    }

    function getActiveTrailNodes() {
        if (!saveData.claimedTrailNodeIds) saveData.claimedTrailNodeIds = [];
        const activeTrails = getActiveTrails();
        const visibleNodes = [];

        activeTrails.forEach(trail => {
            const nodesForTrail = TRAIL_NODES
                .filter(n => n.trail_id === trail.id)
                .sort((a, b) => a.step_order - b.step_order);

            const unclaimed = nodesForTrail.filter(n => !saveData.claimedTrailNodeIds.includes(n.id));
            if (unclaimed.length === 0) return;

            // Disguise trail nodes as mystery caches until the player claims them, to avoid spoiling the trail puzzle
            unclaimed.forEach(n => {
                visibleNodes.push({
                    id: n.id,
                    trailId: trail.id,
                    trailTitle: trail.title,
                    name: 'Mystery Cache',
                    stepOrder: n.step_order,
                    lat: Number(n.lat),
                    lng: Number(n.lng),
                    type: trail.key_item_key,
                    tier: 'personal',
                    isTrailKey: true,
                    markerIcon: '❓',
                    markerColor: '#00b4d8'
                });
            });

        });

        return visibleNodes;
    }

    function getTrailChestProgress() {
        const claimedSet = new Set(saveData.claimedTrailNodeIds || []);
        const openedSet = new Set(saveData.openedTrailChestIds || []);

        return getActiveTrails().map(trail => {
            const nodes = TRAIL_NODES
                .filter(n => n.trail_id === trail.id)
                .sort((a, b) => a.step_order - b.step_order);
            const foundCount = nodes.filter(n => claimedSet.has(n.id)).length;
            const nextNode = nodes.find(n => !claimedSet.has(n.id)) || null;

            return {
                ...trail,
                totalKeys: nodes.length,
                foundKeys: foundCount,
                isComplete: nodes.length > 0 && foundCount >= nodes.length,
                isOpened: openedSet.has(trail.id),
                nextHint: nextNode ? nextNode.hint : null,
                nextLat: nextNode ? Number(nextNode.lat) : null,
                nextLng: nextNode ? Number(nextNode.lng) : null
            };
        });
    }

        function getCompletedTrailHistory() {
        const openedSet = new Set(saveData.openedTrailChestIds || []);
        if (openedSet.size === 0) return [];

        return TRAILS
            .filter(t => openedSet.has(t.id))
            .map(trail => {
                const nodes = TRAIL_NODES.filter(n => n.trail_id === trail.id);
                return {
                    ...trail,
                    totalKeys: nodes.length
                };
            });
    }


    function openTrailChest(trailId) {
        const status = getTrailChestProgress().find(t => t.id === trailId);
        if (!status || !status.isComplete || status.isOpened) return null;

        if (!saveData.openedTrailChestIds) saveData.openedTrailChestIds = [];
        saveData.openedTrailChestIds.push(trailId);

        const rewardQty = status.reward_qty || 1;

        // Consume the trail keys and grant the chest reward
        saveData.crafted[status.key_item_key] = 0;
        grantResource(status.reward_item_key, rewardQty);
        if (!saveData.discovered.includes(status.reward_item_key)) {
            saveData.discovered.push(status.reward_item_key);
        }

        persist();

            // Sync chest reward to Supabase (space timestamps by 4s if rewardQty > 1 to satisfy RPC rate limit)
        if (window.GameAPI) {
        const lastGps = JSON.parse(localStorage.getItem('bristol_last_gps') || 'null');
        const lat = Number.isFinite(lastGps?.lat) ? lastGps.lat : 51.4545;
        const lng = Number.isFinite(lastGps?.lng) ? lastGps.lng : -2.5879;

        for (let i = 0; i < rewardQty; i++) {
            const claimedAt = new Date(Date.now() + i * 4000).toISOString();
            window.GameAPI.claimCollectible(status.reward_item_key, lat, lng, claimedAt).catch(err => {
                console.warn('Cloud trail reward sync warning:', err.message);
            });
        }
    }
        window.dispatchEvent(new Event('gameProgressUpdated'));
        return getDefinition(status.reward_item_key);
    }


    // Defining boundary rings for the playable area (e.g., Bristol city limits) to filter personal collectible spawns. Use bs_postcodes.geojson as the single source of truth to remove hardcoded coordinates.
    let BOUNDARY_RINGS = [];
    let BOUNDARY_BBOX = null;
    const cellCache = new Map();
    let cachedCellCycleId = null;

    function extractBoundaryRings(geometry) {
        if (!geometry) return [];
        if (geometry.type === 'Polygon') return [geometry.coordinates[0]];
        if (geometry.type === 'MultiPolygon') return geometry.coordinates.map(poly => poly[0]);
        if (geometry.type === 'GeometryCollection' && Array.isArray(geometry.geometries)) {
            return geometry.geometries.flatMap(extractBoundaryRings);
        }
        return [];
    }

    function computeBoundingBox(rings) {
        let latMin = Infinity, latMax = -Infinity;
        let lngMin = Infinity, lngMax = -Infinity;

        for (const ring of rings) {
            for (const [lng, lat] of ring) {
                if (lat < latMin) latMin = lat;
                if (lat > latMax) latMax = lat;
                if (lng < lngMin) lngMin = lng;
                if (lng > lngMax) lngMax = lng;
            }
        }
        return Number.isFinite(latMin) ? { latMin, latMax, lngMin, lngMax } : null;
    }

    function isPointInsideBoundary(lat, lng) {
        if (!BOUNDARY_RINGS.length) return false;
        if (BOUNDARY_BBOX && (
            lat < BOUNDARY_BBOX.latMin || lat > BOUNDARY_BBOX.latMax ||
            lng < BOUNDARY_BBOX.lngMin || lng > BOUNDARY_BBOX.lngMax
        )) {
            return false;
        }

        for (const ring of BOUNDARY_RINGS) {
            let inside = false;
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                const xi = ring[i][0], yi = ring[i][1];
                const xj = ring[j][0], yj = ring[j][1];
                const intersect = ((yi > lat) !== (yj > lat)) &&
                    (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi);
                if (intersect) inside = !inside;
            }
            if (inside) return true;
        }
        return false;
    }

    function setBoundaryFeatures(features) {
        BOUNDARY_RINGS = (features || []).flatMap(f => extractBoundaryRings(f.geometry));
        BOUNDARY_BBOX = computeBoundingBox(BOUNDARY_RINGS);
        cellCache.clear();
        window.dispatchEvent(new Event('osmCollectiblesLoaded'));
    }

    function getPlayerSeedSalt() {
        let salt = localStorage.getItem(PLAYER_SALT_KEY);
        if (!salt) {
            salt = (typeof crypto !== 'undefined' && crypto.randomUUID)
                ? crypto.randomUUID()
                : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
            localStorage.setItem(PLAYER_SALT_KEY, salt);
        }
        return salt;
    }

    function hashStringToSeed(str) {
        let h = 1779033703 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
            h = (h << 13) | (h >>> 19);
        }
        return function() {
            h = Math.imul(h ^ (h >>> 16), 2246822507);
            h = Math.imul(h ^ (h >>> 13), 3266489909);
            return (h ^= h >>> 16) >>> 0;
        };
    }

    function mulberry32(seedFn) {
        let a = typeof seedFn === 'function' ? seedFn() : seedFn;
        return function() {
            let t = (a += 0x6D2B79F5);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function getSpawnsForCell(cellX, cellY, cycleId) {
        if (!BOUNDARY_RINGS.length) return [];

        if (cachedCellCycleId !== cycleId) {
            cellCache.clear();
            cachedCellCycleId = cycleId;
        }

        const cacheKey = `${cellX},${cellY}`;
        if (cellCache.has(cacheKey)) {
            return cellCache.get(cacheKey);
        }

        const salt = getPlayerSeedSalt();
        const rng = mulberry32(hashStringToSeed(`bristol-grid-${salt}-${cycleId}-${cellX}-${cellY}`));
        const gen1Types = ["stone", "wood", "water", "metal"];
        const cellNodes = [];

        if (rng() < SPAWN_CHANCE_PER_CELL) {
            const count = 1 + Math.floor(rng() * MAX_SPAWNS_PER_CELL);
            for (let i = 0; i < count; i++) {
                const lat = (cellX + rng()) * CELL_LAT_DEG;
                const lng = (cellY + rng()) * CELL_LNG_DEG;
                const resourceType = gen1Types[Math.floor(rng() * gen1Types.length)];

                if (isPointInsideBoundary(lat, lng)) {
                    cellNodes.push({
                        id: `pers_${cycleId}_${cellX}_${cellY}_${i}`,
                        lat: Number(lat.toFixed(6)),
                        lng: Number(lng.toFixed(6)),
                        type: resourceType,
                        tier: "personal",
                        markerIcon: '❓'
                    });
                }
            }
        }

        if (cellCache.size > 1500) {
            cellCache.clear();
        }
        cellCache.set(cacheKey, cellNodes);
        return cellNodes;
    }

    function getPersonalNodesInBounds(bounds, cycleId, claimedSet) {
        if (!bounds || !BOUNDARY_RINGS.length) return [];

        const minCellX = Math.floor(bounds.latMin / CELL_LAT_DEG);
        const maxCellX = Math.floor(bounds.latMax / CELL_LAT_DEG);
        const minCellY = Math.floor(bounds.lngMin / CELL_LNG_DEG);
        const maxCellY = Math.floor(bounds.lngMax / CELL_LNG_DEG);

        const cellSpan = (maxCellX - minCellX + 1) * (maxCellY - minCellY + 1);
        if (cellSpan > 400) return [];

        const results = [];
        for (let cx = minCellX; cx <= maxCellX; cx++) {
            for (let cy = minCellY; cy <= maxCellY; cy++) {
                const nodes = getSpawnsForCell(cx, cy, cycleId);
                for (const node of nodes) {
                    if (!claimedSet.has(node.id)) {
                        results.push(node);
                    }
                }
            }
        }
        return results;
    }

    // Apply authoritative Supabase inventory rows to local save (separating Gen 1 from Gen 2+ & Unique)
    function applyServerInventory(rows) {
        if (!Array.isArray(rows)) return;

        const gen1Keys = CATALOG_DEFS.filter(d => d.generation === 1).map(d => d.item_key);
        gen1Keys.forEach(k => { saveData.inventory[k] = 0; });
        saveData.crafted = {};
        if (!Array.isArray(saveData.discovered)) saveData.discovered = [];

        rows.forEach(row => {
            const key = row.item_key;
            const qty = Number(row.quantity) || 0;
            if (gen1Keys.includes(key)) {
                saveData.inventory[key] = qty;
            } else {
                if (qty > 0) {
                    saveData.crafted[key] = qty;
                }
                if ((row.discovered_recipe || qty > 0) && !saveData.discovered.includes(key)) {
                    saveData.discovered.push(key);
                }
            }
        });

        persist();
        window.dispatchEvent(new Event('inventorySynced'));
    }

    async function syncFromServer() {
        if (!window.GameAPI || !navigator.onLine) return;

        // 1. Never overwrite local state while offline actions are waiting to flush
        const pendingQueue = window.GameAPI._getQueue
            ? window.GameAPI._getQueue()
            : JSON.parse(localStorage.getItem(window.GameAPI.CACHE_KEYS?.QUEUE) || '[]');
        if (pendingQueue.length > 0) return;

        try {
            const rows = await window.GameAPI.getInventory();
            const localTotal = getWeightedTotal();

            if (Array.isArray(rows) && rows.length > 0) {
                // Cloud has items -> apply authoritative server state
                applyServerInventory(rows);
            } else if (localTotal > 0 && window.GameAPI.syncLocalInventory) {
                // Cloud is empty (e.g., Visitor played offline before first sync) -> upload local save
                const synced = await window.GameAPI.syncLocalInventory(saveData.inventory, 0);
                if (Array.isArray(synced) && synced.length > 0) {
                    applyServerInventory(synced);
                }
            }
        } catch (err) {
            console.warn('Inventory sync skipped (offline):', err.message);
        }
    }

    async function loadLandmarkCollectibles(geoJsonUrl) {
        try {
            const response = await fetch(geoJsonUrl);
            if (!response.ok) return;
            const geojson = await response.json();

            const landmarkNodes = (geojson.features || [])
                .filter(f => f.geometry?.type === "Point" && f.properties?.name)
                .map((feature, idx) => {
                    const props = feature.properties;
                    const [lng, lat] = feature.geometry.coordinates;
                    return {
                        id: props.id || `landmark-${idx + 1}`,
                        name: props.name,
                        lat: lat,
                        lng: lng,
                        type: RESOURCE_STYLES[props.resourceType] ? props.resourceType : "stone",
                        tier: "global",
                        isLandmark: true,
                        funFact: props.funFact || "",
                        attribution: props.attribution || "OpenStreetMap"
                    };
                });

            GLOBAL_COLLECTIBLES.push(...landmarkNodes);
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        } catch (error) {
            console.error("Failed to load landmark GeoJSON:", error);
        }
    }

    async function loadLibraryCollectibles(geoJsonUrl) {
        try {
            const response = await fetch(geoJsonUrl);
            if (!response.ok) return;
            const geojson = await response.json();

            const libraryNodes = (geojson.features || [])
                .filter(f => f.geometry?.type === "Point")
                .map((feature, idx) => {
                    const props = feature.properties || {};
                    const [lng, lat] = feature.geometry.coordinates;
                    const rawId = props["@id"] || feature.id || idx + 1;
                    return {
                        id: `library-${String(rawId).replace(/[^a-zA-Z0-9_-]/g, "-")}`,
                        name: props.name || props.alt_name || "Library Cache",
                        lat: lat,
                        lng: lng,
                        type: "paper",
                        tier: "global",
                        isLandmark: true,
                        isLibrary: true,
                        funFact: props.description || "",
                        attribution: "OpenStreetMap"
                    };
                });

            GLOBAL_COLLECTIBLES.push(...libraryNodes);
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        } catch (error) {
            console.error("Failed to load library GeoJSON:", error);
        }
    }


    async function loadOsmCollectibles(geoJsonUrl) {
        try {
            const response = await fetch(geoJsonUrl);
            const geojson = await response.json();

            const osmCollectibles = geojson.features
                .filter(feature => {
                    const props = feature.properties || {};
                    if (!props.name || props.access === "private" || feature.geometry?.type !== "Point") {
                        return false;
                    }
                    const idHash = String(feature.id || props.name)
                        .split('')
                        .reduce((acc, ch) => acc + ch.charCodeAt(0), 0);
                    return (idHash % 10) < 9; // Alter this threshold to adjust spawn density (0 being no greenery, 10 being all greenery)
                })
                .map(feature => {
                    const props = feature.properties;
                    const [lng, lat] = feature.geometry.coordinates;
                    return {
                        id: `osm-${String(feature.id).replace("/", "-")}`,
                        name: props.name,
                        lat: lat,
                        lng: lng,
                        type: "wood",
                        tier: "global",
                        isGreenery: true
                    };
                });

            GLOBAL_COLLECTIBLES.push(...osmCollectibles);
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        } catch (error) {
            console.error("Failed to load GeoJSON collectibles:", error);
        }
    }

    function normalizeScheduledEvent(row) {
        const rawDow = row.dayofweek ?? row.day_of_week ?? row.dayOfWeek;
        const rawDom = row.dayofmonth ?? row.day_of_month ?? row.dayOfMonth;

        return {
            id: row.id,
            name: row.name || row.title || 'Scheduled Bristol Event',
            lat: Number(row.lat),
            lng: Number(row.lng),
            resourceType: String(row.resourcetype || row.resource_type || row.resourceType || 'metal').toLowerCase(),
            schedule: String(row.schedule || '').toLowerCase(),
            dayOfWeek: rawDow !== null && rawDow !== undefined && rawDow !== '' ? Number(rawDow) : null,
            dayOfMonth: rawDom !== null && rawDom !== undefined && rawDom !== '' ? Number(rawDom) : null,
            startTime: String(row.starttime || row.start_time || row.startTime || '08:00').slice(0, 5),
            endTime: String(row.endtime || row.end_time || row.endTime || '10:00').slice(0, 5),
            scheduleLabel: row.schedulelabel || row.schedule_label || row.scheduleLabel || '',
            areaName: row.areaname || row.area_name || row.areaName || '',
            outcode: row.outcode ? String(row.outcode).trim().toUpperCase() : '',
            description: row.description || ''

        };
    }

    async function loadScheduledCollectibles(forceRefresh = false) {
        try {
            let rows = [];
            if (window.GameAPI && typeof window.GameAPI.getScheduledCollectibles === 'function') {
                rows = await window.GameAPI.getScheduledCollectibles(forceRefresh);
            } else if (typeof sb !== 'undefined') {
                const { data, error } = await sb
                    .from('scheduled_collectibles')
                    .select('*')
                    .order('id', { ascending: true });
                if (error) console.warn('Database scheduled_collectibles error:', error.message);
                rows = data || [];
            }

            SCHEDULED_COLLECTIBLES = (rows || []).map(normalizeScheduledEvent);
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        } catch (error) {
            console.error("Failed to load scheduled collectibles from database:", error);
        }
    }

    function isScheduledEventActive(event, now = new Date()) {
        const currentMinutes = now.getHours() * 60 + now.getMinutes();
        const [startH, startM] = String(event.startTime || "08:00").split(":").map(Number);
        const [endH, endM] = String(event.endTime || "10:00").split(":").map(Number);

        if (currentMinutes < (startH * 60 + (startM || 0)) || currentMinutes >= (endH * 60 + (endM || 0))) {
            return false;
        }
        if (event.schedule === "weekly") return now.getDay() === Number(event.dayOfWeek);
        if (event.schedule === "monthly") return now.getDate() === Number(event.dayOfMonth);
        return false;
    }

    function getActiveScheduledNodes() {
        const now = new Date();
        const datePart = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
        if (!saveData.claimedScheduledKeys) saveData.claimedScheduledKeys = [];

        return SCHEDULED_COLLECTIBLES
            .filter(ev => isScheduledEventActive(ev, now))
            .map(ev => ({
                id: `${ev.id}-${datePart}`,
                name: ev.name,
                lat: ev.lat,
                lng: ev.lng,
                // Allow scheduled events to award either Gen 1 resources OR Unique collectibles
                type: ev.resourceType || "metal",
                tier: "global",
                isScheduled: true,
                scheduleLabel: ev.scheduleLabel || `Active ${ev.startTime}–${ev.endTime}`,
                outcode: ev.outcode ? String(ev.outcode).trim().toUpperCase() : ''
            }))
            .filter(node => !saveData.claimedScheduledKeys.includes(node.id));
    }

    async function getUpcomingScheduledCollectibles(daysAhead = 3) {
        if (navigator.onLine) {
            await loadScheduledCollectibles(true);
        } else if (!Array.isArray(SCHEDULED_COLLECTIBLES) || SCHEDULED_COLLECTIBLES.length === 0) {
            await loadScheduledCollectibles(false);
        }

        const now = new Date();
        const upcoming = [];

        for (let offset = 0; offset < daysAhead; offset++) {
            const targetDate = new Date(now.getFullYear(), now.getMonth(), now.getDate() + offset);
            const dow = targetDate.getDay();
            const dom = targetDate.getDate();

            (SCHEDULED_COLLECTIBLES || []).forEach(ev => {
                const matchesDay =
                    (ev.schedule === 'weekly' && dow === Number(ev.dayOfWeek)) ||
                    (ev.schedule === 'monthly' && dom === Number(ev.dayOfMonth));
                if (!matchesDay) return;

                const [startH, startM] = String(ev.startTime || '08:00').split(':').map(Number);
                const [endH, endM] = String(ev.endTime || '10:00').split(':').map(Number);

                const startsAt = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), startH, startM || 0);

                const endsAt = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate(), endH, endM || 0);

                if (endsAt < now) return;

                upcoming.push({
                    id: `${ev.id}-${startsAt.toISOString()}`,
                    title: ev.name,
                    item_key: ev.resourceType || 'metal',
                    area_name: ev.areaName || 'Across Bristol',
                    outcode: ev.outcode || '',
                    lat: ev.lat,
                    lng: ev.lng, 
                    starts_at: startsAt.toISOString(),
                    ends_at: endsAt.toISOString(),
                    description: ev.description || ev.scheduleLabel || ''
                });

            });
        }

        return upcoming.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at));
    }

    const RECIPES = {
        masonry_block: { label: "Masonry Block", cost: { stone: 2, water: 1 } },
        reinforced_beam: { label: "Reinforced Beam", cost: { wood: 2, metal: 1 } }
    };

    let saveData = loadSave();

    function loadSave() {
        try {
            const raw = localStorage.getItem(STORAGE_KEY);
            if (raw) {
                const parsed = JSON.parse(raw);
                // Migrate & purge legacy 25k personalNodes array if upgrading from older save
                if (Array.isArray(parsed.personalNodes)) {
                    const legacyClaimed = parsed.personalNodes.filter(n => n.claimed).map(n => n.id);
                    parsed.claimedPersonalIds = Array.from(new Set([...(parsed.claimedPersonalIds || []), ...legacyClaimed]));
                    delete parsed.personalNodes;
                }
                return parsed;
            }
        } catch (e) {
            console.warn("Save load failed, resetting.", e);
        }
        return {
            inventory: { stone: 0, wood: 0, water: 0, metal: 0 },
            crafted: {},
            discovered: [],
            claimedGlobalIds: [],
            globalCycleId: null, 
            claimedScheduledKeys: [],
            personalCycleId: null,
            claimedPersonalIds: [],
            claimedTrailNodeIds: [],
            openedTrailChestIds: [],
            xp: 0,
        };
    }


    loadCatalog();
    loadLandmarkCollectibles("assets/bs_landmarks.geojson");
    loadOsmCollectibles("assets/bs_greenery.geojson");
    loadLibraryCollectibles("assets/bs_libraries.geojson");
    loadScheduledCollectibles();
    loadTrails();

    function persist() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
    }

    function getCurrentMidnightCycleId() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-0000`;
    }

    function getCurrentWeeklyCycleId() {
    const now = new Date();
    const day = now.getDay(); // 0 = Sun, 1 = Mon, ..., 6 = Sat
    const diffToMonday = day === 0 ? -6 : 1 - day;
    const monday = new Date(now.getFullYear(), now.getMonth(), now.getDate() + diffToMonday);
    return `${monday.getFullYear()}-${String(monday.getMonth() + 1).padStart(2, '0')}-${String(monday.getDate()).padStart(2, '0')}`;
    }

    function hashStringToSeed(str) {
        let h = 1779033703 ^ str.length;
        for (let i = 0; i < str.length; i++) {
            h = Math.imul(h ^ str.charCodeAt(i), 3432918353);
            h = (h << 13) | (h >>> 19);
        }
        return function() {
            h = Math.imul(h ^ (h >>> 16), 2246822507);
            h = Math.imul(h ^ (h >>> 13), 3266489909);
            return (h ^= h >>> 16) >>> 0;
        };
    }

    function mulberry32(seedFn) {
        let a = typeof seedFn === 'function' ? seedFn() : seedFn;
        return function() {
            let t = (a += 0x6D2B79F5);
            t = Math.imul(t ^ (t >>> 15), t | 1);
            t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
            return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
        };
    }

    function generatePersonalSpawns(cycleId) {
        const seed = hashStringToSeed("bristol-personal-" + cycleId);
        const rng = mulberry32(seed);
        const gen1Types = ["stone", "wood", "water", "metal"];

        const polygonBoxes = BOUNDARY_RINGS.map(ring => {
            let latMin = Infinity, latMax = -Infinity, lngMin = Infinity, lngMax = -Infinity;
            for (const [lng, lat] of ring) {
                if (lat < latMin) latMin = lat;
                if (lat > latMax) latMax = lat;
                if (lng < lngMin) lngMin = lng;
                if (lng > lngMax) lngMax = lng;
            }
            const weight = (latMax - latMin) * (lngMax - lngMin);
            return { ring, latMin, latMax, lngMin, lngMax, weight };
        });

        if (!polygonBoxes.length) return [];

        let totalWeight = 0;
        const cumulative = polygonBoxes.map(b => (totalWeight += b.weight));

        // Increase or decrease this number to tune spawn density across Bristol
        const targetCount = 25000;
        const spawns = [];
        let attempts = 0;
        const maxAttempts = targetCount * 5;

        while (spawns.length < targetCount && attempts < maxAttempts) {
            attempts++;

            const r = rng() * totalWeight;
            let idx = cumulative.findIndex(w => w >= r);
            if (idx === -1) idx = 0;
            const box = polygonBoxes[idx];

            const lat = box.latMin + rng() * (box.latMax - box.latMin);
            const lng = box.lngMin + rng() * (box.lngMax - box.lngMin);

            let inside = false;
            const ring = box.ring;
            for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
                const xi = ring[i][0], yi = ring[i][1];
                const xj = ring[j][0], yj = ring[j][1];
                if (((yi > lat) !== (yj > lat)) && (lng < (xj - xi) * (lat - yi) / (yj - yi) + xi)) {
                    inside = !inside;
                }
            }

            if (inside) {
                const resourceType = gen1Types[Math.floor(rng() * gen1Types.length)];
                spawns.push({
                    id: `pers_${cycleId}_${spawns.length}`,
                    lat: Number(lat.toFixed(6)),
                    lng: Number(lng.toFixed(6)),
                    type: resourceType,
                    tier: "personal"
                });
            }
        }

        return spawns;
    }


    function ensureDailySpawns() {
        let dirty = false;

        const activeCycle = getCurrentMidnightCycleId();
        if (saveData.personalCycleId !== activeCycle) {
            saveData.personalCycleId = activeCycle;
            saveData.claimedPersonalIds = [];
            cellCache.clear();
            dirty = true;
        }

        const activeWeek = getCurrentWeeklyCycleId();
        if (saveData.globalCycleId !== activeWeek) {
            saveData.globalCycleId = activeWeek;
            saveData.claimedGlobalIds = [];
            dirty = true;
        }

        if (dirty) persist();
        return activeCycle;
    }


    function getActiveNodes(queryBounds = null) {
        const activeCycle = ensureDailySpawns();
        const claimedSet = new Set(saveData.claimedPersonalIds || []);
        const personalMap = new Map();

        // 1. Gather personal spawns for the requested viewport bounds (when zoomed in)
        if (queryBounds) {
            getPersonalNodesInBounds(queryBounds, activeCycle, claimedSet).forEach(n => {
                personalMap.set(n.id, n);
            });
        }

        // 2. Always include a ~250m pocket around the player's last known GPS fix so
        //    checkProximity() works even if the user pans the map away from themselves
        try {
            const lastGps = JSON.parse(localStorage.getItem('bristol_last_gps') || 'null');
            if (lastGps && Number.isFinite(lastGps.lat) && Number.isFinite(lastGps.lng)) {
                const gpsBounds = {
                    latMin: lastGps.lat - 0.0025,
                    latMax: lastGps.lat + 0.0025,
                    lngMin: lastGps.lng - 0.0040,
                    lngMax: lastGps.lng + 0.0040
                };
                getPersonalNodesInBounds(gpsBounds, activeCycle, claimedSet).forEach(n => {
                    personalMap.set(n.id, n);
                });
            }
        } catch {}

        return [
            ...GLOBAL_COLLECTIBLES
                .filter(n => !saveData.claimedGlobalIds.includes(n.id))
                .map(n => ({
                    ...n,
                    markerIcon: n.isLandmark ? '🏛️' : (n.isGreenery ? '🪵' : '❓')
                })),
            ...getActiveScheduledNodes(),
            ...getActiveTrailNodes(),
            ...Array.from(personalMap.values())
        ];
    }

    function claimNode(node) {
        const def = getDefinition(node.type);
        if (def.generation === 1) {
            saveData.inventory[node.type] = (saveData.inventory[node.type] || 0) + 1;
        } else {
            if (!saveData.crafted) saveData.crafted = {};
            if (!saveData.discovered) saveData.discovered = [];
            saveData.crafted[node.type] = (saveData.crafted[node.type] || 0) + 1;
            if (!saveData.discovered.includes(node.type)) {
                saveData.discovered.push(node.type);
            }
        }

        if (node.isScheduled) {
            if (!saveData.claimedScheduledKeys) saveData.claimedScheduledKeys = [];
            saveData.claimedScheduledKeys.push(node.id);
        } else if (node.tier === "global") {
            saveData.claimedGlobalIds.push(node.id);
        } else {
            if (!saveData.claimedPersonalIds) saveData.claimedPersonalIds = [];
            if (!saveData.claimedPersonalIds.includes(node.id)) {
                saveData.claimedPersonalIds.push(node.id);
            }
        }

        if (node.isTrailKey) {
            if (!saveData.claimedTrailNodeIds) saveData.claimedTrailNodeIds = [];
            if (!saveData.claimedTrailNodeIds.includes(node.id)) {
                saveData.claimedTrailNodeIds.push(node.id);
            }
            if (!saveData.crafted) saveData.crafted = {};
            if (!saveData.discovered) saveData.discovered = [];

            saveData.totalClaimed = (saveData.totalClaimed || 0) + 1;
            saveData.xp = (saveData.xp || 0) + (Number(def.base_value) || 1);
            persist();

            if (window.GameAPI) {
                window.GameAPI.claimCollectible(node.type, node.lat, node.lng).catch(err => {
                    console.warn('Cloud trail key sync warning:', err.message);
                });
            }

            window.dispatchEvent(new Event('gameProgressUpdated'));
            return { label: 'Key Found', icon: '🗝️', color: '#64748b' };
        }


        saveData.totalClaimed = (saveData.totalClaimed || 0) + 1;
        persist();

        if (window.GameAPI) {
            window.GameAPI.claimCollectible(node.type, node.lat, node.lng).catch(err => {
                console.warn('Cloud claim sync warning:', err.message);
            });
        }

        window.dispatchEvent(new Event('gameProgressUpdated'));
        return { label: def.name, icon: def.icon, color: GEN1_COLORS[node.type] || "#ffb703" };
    }


    function grantResource(type, amount = 1) {
        const def = getDefinition(type);
        if (def.generation === 1) {
            saveData.inventory[type] = (saveData.inventory[type] || 0) + amount;
        } else {
            if (!saveData.crafted) saveData.crafted = {};
            saveData.crafted[type] = (saveData.crafted[type] || 0) + amount;
        }
        persist();
        return { label: def.name, icon: def.icon };
    }

    // Deducts ingredients from either Gen 1 (saveData.inventory) or Gen 2+ (saveData.crafted)
    function consumeResources(costMap) {
        if (!saveData.crafted) saveData.crafted = {};
        for (const [type, qty] of Object.entries(costMap)) {
            const avail = (saveData.inventory[type] || 0) + (saveData.crafted[type] || 0);
            if (avail < qty) return false;
        }
        for (const [type, qty] of Object.entries(costMap)) {
            if ((saveData.inventory[type] || 0) >= qty) {
                saveData.inventory[type] -= qty;
            } else {
                saveData.crafted[type] -= qty;
            }
        }
        persist();
        return true;
    }

    function addCraftedItem(itemId) {
        if (!saveData.crafted) saveData.crafted = {};
        if (!saveData.discovered) saveData.discovered = [];
        saveData.crafted[itemId] = (saveData.crafted[itemId] || 0) + 1;
        if (!saveData.discovered.includes(itemId)) {
            saveData.discovered.push(itemId);
        }
        persist();
        window.dispatchEvent(new Event('gameProgressUpdated'));
    }

    // Unified count helper for any item_key across Gen 1, Gen 2+, and Unique
    function getItemCount(itemKey) {
        return (saveData.inventory?.[itemKey] || 0) + (saveData.crafted?.[itemKey] || 0);
    }

    // Computes total base-collectible value using each definition's base_value (Gen 1 = 1, Gen 2 = 2, Gen 3 = 4, etc.)
    function getWeightedTotal() {
        return CATALOG_DEFS.reduce((sum, def) => {
            return sum + getItemCount(def.item_key) * (Number(def.base_value) || 1);
        }, 0);
    }

    // Track player level offline identically to server-side logic
    // Matches SQL calculate_player_level(xp): Lvl 1 = 0, Lvl 2 = 10, Lvl 3 = 30, Lvl 4 = 60...
    function calculateLevel(xp) {
        const safeXp = Math.max(0, Number(xp) || 0);
        return Math.max(1, Math.floor((1 + Math.sqrt(1 + (8 * safeXp) / 10)) / 2));
    }

    function getLevelProgress(xp) {
        const safeXp = Math.max(0, Number(xp) || 0);
        const level = calculateLevel(safeXp);
        const currentLevelFloor = 5 * (level - 1) * level;
        const nextLevelFloor = 5 * level * (level + 1);
        return {
            xp: safeXp,
            level,
            currentLevelFloor,
            nextLevelFloor,
            pct: Math.min(100, Math.round(((safeXp - currentLevelFloor) / (nextLevelFloor - currentLevelFloor)) * 100))
        };
    }

    function getXp() {
        return Math.max(Number(saveData.xp) || 0, getWeightedTotal());
    }

    function setXp(serverXp) {
        const next = Math.max(getXp(), Number(serverXp) || 0);
        if (next !== saveData.xp) {
            saveData.xp = next;
            persist();
            window.dispatchEvent(new Event('gameProgressUpdated'));
        }
    }



    return {
        styles: RESOURCE_STYLES,
        recipes: RECIPES,
        loadCatalog,
        getCatalogDefinitions: () => CATALOG_DEFS,
        getNormalizedRecipes,
        getForgeableKeys,
        getDefinition,
        getItemCount,
        getWeightedTotal,
        applyServerInventory,
        syncFromServer,
        getInventory: () => saveData.inventory,
        getCrafted: () => saveData.crafted || {},
        getDiscovered: () => saveData.discovered || [],
        ensureDailySpawns,
        getActiveNodes,
        claimNode,
        grantResource,
        consumeResources,
        addCraftedItem,
        setBoundaryFeatures,
        getUpcomingScheduledCollectibles,
        getTrailChestProgress,
        openTrailChest,
        getCompletedTrailHistory,
        loadTrails,
        getXp,
        setXp,
        calculateLevel,
        getLevelProgress
    };
})();
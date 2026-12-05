window.CollectibleManager = (function() {
    const STORAGE_KEY = "bristol_game_save_v1";

    const RESOURCE_STYLES = {
        stone: { label: "Stone", icon: "🪨", color: "#94a3b8" },
        wood:  { label: "Wood",  icon: "🪵", color: "#d97706" },
        water: { label: "Water", icon: "💧", color: "#38bdf8" },
        metal: { label: "Metal", icon: "⚙️", color: "#e2e8f0" }
    };

    const GLOBAL_COLLECTIBLES = [];
    let SCHEDULED_COLLECTIBLES = [];

    // Defining boundary rings for the playable area (e.g., Bristol city limits) to filter personal collectible spawns. Use bs_postcodes.geojson as the single source of truth to remove hardcoded coordinates.
    let BOUNDARY_RINGS = [];
    let BOUNDARY_BBOX = null; // { latMin, latMax, lngMin, lngMax }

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
        if (!BOUNDARY_RINGS.length) return true; // Fallback before GeoJSON finishes loading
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

        if (!BOUNDARY_RINGS.length) return;

        // If today's personal spawns haven't been generated yet (waiting on GeoJSON), generate now
        const activeCycle = getCurrentMidnightCycleId();
        if (saveData.personalCycleId !== activeCycle || !Array.isArray(saveData.personalNodes) || saveData.personalNodes.length === 0) {
            saveData.personalCycleId = activeCycle;
            saveData.personalNodes = generatePersonalSpawns(activeCycle);
            persist();
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
            return;
        }

        // Otherwise prune any legacy nodes that fell outside the boundary
        const beforeCount = saveData.personalNodes.length;
        saveData.personalNodes = saveData.personalNodes.filter(n =>
            isPointInsideBoundary(n.lat, n.lng)
        );
        if (saveData.personalNodes.length !== beforeCount) {
            persist();
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        }
    }

    function applyServerInventory(rows) {
        if (!Array.isArray(rows)) return;

        const gen1Keys = ['stone', 'wood', 'water', 'metal'];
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
            const localTotal = Object.values(saveData.inventory || {}).reduce((s, n) => s + (n || 0), 0)
                            + Object.values(saveData.crafted || {}).reduce((s, n) => s + (n || 0), 0);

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
                    return (idHash % 10) < 3;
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
                if (error) console.warn('Supabase scheduled_collectibles error:', error.message);
                rows = data || [];
            }

            SCHEDULED_COLLECTIBLES = (rows || []).map(normalizeScheduledEvent);
            window.dispatchEvent(new Event('osmCollectiblesLoaded'));
        } catch (error) {
            console.error("Failed to load scheduled collectibles from Supabase:", error);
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
                type: RESOURCE_STYLES[ev.resourceType] ? ev.resourceType : "metal",
                tier: "global",
                isScheduled: true,
                scheduleLabel: ev.scheduleLabel || `Active ${ev.startTime}–${ev.endTime}`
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
                    lat: ev.lat,
                    lng: ev.lng,
                    item_key: RESOURCE_STYLES[ev.resourceType] ? ev.resourceType : 'metal',
                    area_name: ev.areaName || `${ev.lat.toFixed(4)}, ${ev.lng.toFixed(4)}`,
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
            if (raw) return JSON.parse(raw);
        } catch (e) {
            console.warn("Save load failed, resetting.", e);
        }
        return {
            inventory: { stone: 0, wood: 0, water: 0, metal: 0 },
            crafted: {},
            discovered: [],
            claimedGlobalIds: [],
            claimedScheduledKeys: [],
            personalCycleId: null,
            personalNodes: []
        };
    }

    loadLandmarkCollectibles("assets/bs_landmarks.geojson");
    loadOsmCollectibles("assets/bs_greenery.geojson");
    loadScheduledCollectibles();


    function persist() {
        localStorage.setItem(STORAGE_KEY, JSON.stringify(saveData));
    }

    function getCurrentMidnightCycleId() {
        const now = new Date();
        return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}-0000`;
    }

    // Generate a deterministic pseudo-random number generator based on a string seed. More efficient than Math.random() for generating many collectibles in a tight loop.
    function generatePersonalSpawns(cycleId) {
        const seed = hashStringToSeed("bristol-personal-" + cycleId);
        const rng = mulberry32(seed);

        // Greater Bristol bounding box (Avonmouth to Keynsham, Cribbs to Airport)
        const latMin = 51.3900, latMax = 51.5250;
        const lngMin = -2.7100, lngMax = -2.4800;

        // 1. Tune density here (collection radius in game.js is 30m)
        const targetCount = 4500;
        const minDistanceMeters = 75;

        const latMeters = 111320;
        const lngMeters = 111320 * Math.cos(((latMin + latMax) / 2) * Math.PI / 180);

        // Spatial hash grid sized to minDistanceMeters for O(1) neighbor checks
        const cellDegLat = minDistanceMeters / latMeters;
        const cellDegLng = minDistanceMeters / lngMeters;
        const grid = new Map();

        const spawns = [];
        let attempts = 0;
        const maxAttempts = targetCount * 25;

        while (spawns.length < targetCount && attempts < maxAttempts) {
            attempts++;
            const lat = latMin + rng() * (latMax - latMin);
            const lng = lngMin + rng() * (lngMax - lngMin);

            const gx = Math.floor((lng - lngMin) / cellDegLng);
            const gy = Math.floor((lat - latMin) / cellDegLat);

            let tooClose = false;
            for (let dx = -1; dx <= 1 && !tooClose; dx++) {
                for (let dy = -1; dy <= 1 && !tooClose; dy++) {
                    const bucket = grid.get(`${gx + dx},${gy + dy}`);
                    if (!bucket) continue;
                    for (let i = 0; i < bucket.length; i++) {
                        const s = bucket[i];
                        const dLat = (s.lat - lat) * latMeters;
                        const dLng = (s.lng - lng) * lngMeters;
                        if ((dLat * dLat + dLng * dLng) < (minDistanceMeters * minDistanceMeters)) {
                            tooClose = true;
                            break;
                        }
                    }
                }
            }

            if (!tooClose) {
                const node = {
                    id: `pers_${cycleId}_${spawns.length}`,
                    lat: Number(lat.toFixed(6)),
                    lng: Number(lng.toFixed(6))
                };
                spawns.push(node);

                const key = `${gx},${gy}`;
                if (!grid.has(key)) grid.set(key, []);
                grid.get(key).push(node);
            }
        }

        return spawns;
    }


    function ensureDailySpawns() {
        const activeCycle = getCurrentMidnightCycleId();
        // Wait until bs_postcodes.geojson sets BOUNDARY_BBOX before generating daily spawns
        if (!BOUNDARY_BBOX) return activeCycle;

        if (saveData.personalCycleId !== activeCycle || !saveData.personalNodes.length) {
            saveData.personalCycleId = activeCycle;
            saveData.personalNodes = generatePersonalSpawns(activeCycle);
            persist();
        }
        return activeCycle;
    }

    function getActiveNodes() {
        ensureDailySpawns();
        return [
            ...GLOBAL_COLLECTIBLES.filter(n => !saveData.claimedGlobalIds.includes(n.id)),
            ...getActiveScheduledNodes(),
            ...saveData.personalNodes.filter(n => !n.claimed)
        ];
    }

function claimNode(node) {
    saveData.inventory[node.type] = (saveData.inventory[node.type] || 0) + 1;
    if (node.isScheduled) {
        if (!saveData.claimedScheduledKeys) saveData.claimedScheduledKeys = [];
        saveData.claimedScheduledKeys.push(node.id);
    } else if (node.tier === "global") {
        saveData.claimedGlobalIds.push(node.id);
    } else {
        const target = saveData.personalNodes.find(n => n.id === node.id);
        if (target) target.claimed = true;
    }
    persist();

    if (window.GameAPI) {
        window.GameAPI.claimCollectible(node.type, node.lat, node.lng).catch(err => {
            console.warn('Cloud claim sync warning:', err.message);
        });
    }

    saveData.totalClaimed = (saveData.totalClaimed || 0) + 1;
    persist();
    window.dispatchEvent(new Event('gameProgressUpdated'));

    return RESOURCE_STYLES[node.type];
}

    function grantResource(type, amount = 1) {
        if (!RESOURCE_STYLES[type]) return null;
        saveData.inventory[type] = (saveData.inventory[type] || 0) + amount;
        persist();
        return RESOURCE_STYLES[type];
    }

    function consumeResources(costMap) {
        for (const [type, qty] of Object.entries(costMap)) {
            if ((saveData.inventory[type] || 0) < qty) return false;
        }
        for (const [type, qty] of Object.entries(costMap)) {
            saveData.inventory[type] -= qty;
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

    return {
        styles: RESOURCE_STYLES,
        recipes: RECIPES,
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
        getUpcomingScheduledCollectibles
    };
})();

const statusDisplay = document.getElementById('gps-status');
const coordDisplay = document.getElementById('gps-coords');
const refreshDisplay = document.getElementById('refresh-status');
const claimBtn = document.getElementById('claim-btn');
const recentreBtn = document.getElementById('recentre-btn');

// Circle Radii (in metres — diameter is double the radius)
const PLAYER_PULSE_RADIUS = 25;    // 50m diameter pulsing ring around player
const GLOBAL_NODE_RADIUS = 40;     // 80m diameter for Global landmarks (increase as desired)
const PERSONAL_NODE_RADIUS = 30;   // 60m diameter for Personal spawns (increase as desired)

// Safety & Anti-Cheat Constants (20 mph = 8.94 m/s)
const MAX_WALKING_SPEED_MPS = 8.94; 
const TELEPORT_SPEED_MPS = 45.0; // ~100 mph (flags obvious spoofing)

let lastValidFix = null; // { latlng: L.LatLng, timestamp: number }
let isPassengerConfirmed = false;
let safetyOverlay = null;

window.onerror = function(msg, url, line) {
    statusDisplay.style.color = "#e63946";
    statusDisplay.textContent = "JS Error: " + msg + " (Line " + line + ")";
};

// Build the un-dismissible 15mph safety overlay dynamically
function initSafetyOverlay() {
    safetyOverlay = document.createElement('div');
    safetyOverlay.id = 'safety-overlay';
    safetyOverlay.style.cssText = `
        display: none; position: fixed; inset: 0; z-index: 9999;
        background: rgba(13, 27, 42, 0.92); backdrop-filter: blur(8px);
        color: #e0e1dd; flex-direction: column; align-items: center;
        justify-content: center; text-align: center; padding: 24px;
    `;
    safetyOverlay.innerHTML = `
        <div style="font-size: 42px; margin-bottom: 12px;">🚌</div>
        <h2 style="color: #ffb703; margin-bottom: 10px;">Moving Fast!</h2>
        <p style="max-width: 320px; line-height: 1.5; margin-bottom: 20px;">
            You're travelling over 20 mph. Are you on the bus? Confirm you are a passenger to keep exploring safely.
        </p>
        <button id="confirm-passenger-btn" style="
            padding: 12px 24px; background: #00b4d8; color: #0d1b2a;
            border: none; border-radius: 8px; font-weight: bold; font-size: 16px; cursor: pointer;
        ">I am a Passenger</button>
    `;
    document.body.appendChild(safetyOverlay);

    document.getElementById('confirm-passenger-btn').addEventListener('click', () => {
        isPassengerConfirmed = true;
        safetyOverlay.style.display = 'none';
    });
}

    // First-visit welcome splash screen
    function initWelcomeSplash(onStartCallback) {
        const SPLASH_KEY = 'bristol_explorer_welcomed_v1';

        // Returning player: skip splash and start immediately
        if (localStorage.getItem(SPLASH_KEY) === 'true') {
            onStartCallback();
            return;
        }

        const splashOverlay = document.createElement('div');
        splashOverlay.id = 'welcome-splash-overlay';
        splashOverlay.style.cssText = `
            display: flex; position: fixed; inset: 0; z-index: 10000;
            background: rgba(13, 27, 42, 0.96); backdrop-filter: blur(10px);
            color: #e0e1dd; flex-direction: column; align-items: center;
            justify-content: space-between; text-align: center;
            padding: 24px 20px env(safe-area-inset-bottom, 24px);
            box-sizing: border-box;
        `;

        splashOverlay.innerHTML = `
            <div style="flex-shrink: 0;">
                <div style="font-size: 44px; margin-bottom: 6px;">🧭</div>
                <h1 style="color: #ffb703; margin: 0 0 12px; font-size: 24px;">Welcome to Bristol Explorer</h1>
            </div>

            <div style="
                flex: 1; min-height: 0; overflow-y: auto; -webkit-overflow-scrolling: touch;
                max-width: 360px; width: 100%; text-align: left;
                background: rgba(255, 255, 255, 0.06); border: 1px solid rgba(0, 180, 216, 0.3);
                border-radius: 12px; padding: 14px 16px; margin-bottom: 16px;
                font-size: 14px; line-height: 1.55; color: #cbd5e1;
            ">
                <p style="margin: 0 0 12px;">
                    Welcome to Bristol Explorer! A geolocation game where you explore the real-life city to discover secret digital caches.
                </p>
                <p style="margin: 0 0 12px;">
                    The caches contain resources to collect (see the <strong>Inventory</strong> tab). For example, green spaces in Bristol contain wood caches. Combine resources in the <strong>Forge</strong> to expand your collection and discover new combinations.
                </p>
                <p style="margin: 0 0 12px;">
                    Secret trails are hidden across the city, and some caches are only available at certain times of the day, week, or month. Keep exploring to find them all!
                </p>
                <p style="margin: 0 0 12px;">
                    Upgrade (for free, like everything in this game) to a <strong>Bristol Resident</strong> account to unlock daily features and leaderboards.
                </p>
                <p style="margin: 0 0 12px;">
                    See the <strong>FAQs</strong> in the Settings tab for all the information you need to play.
                </p>
                <p style="margin: 0;">
                    To get you exploring Bristol, this game requires access to your device's <strong>location</strong> and <strong>compass</strong>. Enable these by tapping <strong>Start Exploring</strong> below. Get out there and discover Bristol!
                </p>
            </div>

            <button id="start-exploring-btn" style="
                flex-shrink: 0; width: 100%; max-width: 360px;
                padding: 14px 28px; background: #00b4d8; color: #0d1b2a;
                border: none; border-radius: 10px; font-weight: bold; font-size: 17px;
                cursor: pointer; box-shadow: 0 4px 14px rgba(0, 180, 216, 0.4);
            ">Start Exploring</button>
        `;


        document.body.appendChild(splashOverlay);

        document.getElementById('start-exploring-btn').addEventListener('click', () => {
            // Must run synchronously inside click handler for iOS 13+ Safari permission
            requestCompassAccess();

            localStorage.setItem(SPLASH_KEY, 'true');
            splashOverlay.style.display = 'none';
            splashOverlay.remove();

            onStartCallback();
        });
    }


// Collectible reveal overlay for claiming mystery resources
let revealOverlay = null;
let revealTimeout = null;

function initRevealOverlay() {
    revealOverlay = document.createElement('div');
    revealOverlay.id = 'claim-reveal-overlay';
    revealOverlay.innerHTML = `
        <div class="reveal-card">
            <div class="reveal-title">You found</div>
            <div class="reveal-icon" id="reveal-icon">❓</div>
            <div class="reveal-label" id="reveal-label">Resource</div>
        </div>
    `;
    document.body.appendChild(revealOverlay);
}

let currentHeading = null;

function createPlayerDivIcon() {
    return L.divIcon({
        className: '', // Prevent default Leaflet white square background
        iconSize: [48,48],
        iconAnchor:[24,24], // Centres the dot directly on the GPS coordinate
        html: `
            <div class="player-avatar-wrapper">
                <div class="player-heading-cone" id="player-cone"></div>
                <div class="player-core-dot"></div>
            </div>
        `
    });
}



function updatePlayerHeading(degrees) {
    if (degrees === null || degrees === undefined || Number.isNaN(degrees)) return;
    currentHeading = degrees;
    const cone = document.getElementById('player-cone');
    if (cone) {
        cone.classList.add('active');
        cone.style.transform = `rotate(${Math.round(degrees)}deg)`;
    }
}

let compassAttached = false;

function attachCompassEvents() {
    if (compassAttached) return;
    compassAttached = true;

    const handleOrientation = (event) => {
        let heading = null;

        // iOS Safari provides webkitCompassHeading (0 = North, clockwise)
        if (typeof event.webkitCompassHeading === 'number') {
            heading = event.webkitCompassHeading;
        } 
        // Android Chrome provides alpha relative to North on deviceorientationabsolute
        else if (event.absolute === true && typeof event.alpha === 'number') {
            heading = (360 - event.alpha) % 360;
        }

        if (heading !== null) {
            updatePlayerHeading(heading);
        }
    };

    if ('ondeviceorientationabsolute' in window) {
        window.addEventListener('deviceorientationabsolute', handleOrientation, true);
    } else if ('ondeviceorientation' in window) {
        window.addEventListener('deviceorientation', handleOrientation, true);
    }
}

// Safely requests iOS 13+ Motion & Orientation permission on user tap, or attaches immediately on Android
function requestCompassAccess() {
    if (typeof DeviceOrientationEvent !== 'undefined' &&
        typeof DeviceOrientationEvent.requestPermission === 'function') {
        DeviceOrientationEvent.requestPermission()
            .then((permissionState) => {
                if (permissionState === 'granted') {
                    attachCompassEvents();
                }
            })
            .catch((err) => console.warn('Compass permission skipped:', err));
    } else {
        attachCompassEvents();
    }
}

function updateMapLevelBadge() {
    const profileBtn = document.getElementById('profile-btn'); // adjust to your profile button ID
    if (!profileBtn) return;

    let badge = document.getElementById('map-level-badge');
    if (!badge) {
        profileBtn.style.position = 'relative';
        badge = document.createElement('span');
        badge.id = 'map-level-badge';
        badge.style.cssText = `
            position: absolute; top: -10px; left: 50%; transform: translateX(-50%);
            background: #ffb703; color: #0d1b2a; font-size: 10px; font-weight: 800;
            padding: 1px 6px; border-radius: 999px; border: 1.5px solid #0d1b2a;
            line-height: 1.2; white-space: nowrap; pointer-events: none;
            box-shadow: 0 2px 4px rgba(0,0,0,0.4);
        `;
        profileBtn.appendChild(badge);
    }

    const xp = window.CollectibleManager?.getXp?.() ?? 0;
    const lvl = window.CollectibleManager?.calculateLevel?.(xp) ?? 1;
    badge.textContent = `lvl${lvl}`;
}


function showClaimReveal(style) {
    if (!revealOverlay) return;
    document.getElementById('reveal-icon').textContent = style.icon;
    document.getElementById('reveal-label').textContent = style.label;

    revealOverlay.classList.add('visible');

    if (revealTimeout) clearTimeout(revealTimeout);
    revealTimeout = setTimeout(() => {
        revealOverlay.classList.remove('visible');
    }, 2000);
}

    // In game.js, stop before Auth Session if window.sb failed to initialize:
    window.addEventListener('DOMContentLoaded', () => {

    // Also check if InventoryUI loaded properly
    if (!window.InventoryUI) {
    if (window.showDebugError) window.showDebugError('5. InventoryUI', 'inventory.js crashed (check for syntax error)');
    }

    // 1. Supabase session booted in debugger block above.

    // 2. Continue with your existing map & UI setup
    initSafetyOverlay();
    initRevealOverlay();
    const CM = window.CollectibleManager;

    function updateInventoryUI() {
        const inv = CM.getInventory();
        const elStone = document.getElementById('count-stone');
        const elWood = document.getElementById('count-wood');
        const elWater = document.getElementById('count-water');
        const elMetal = document.getElementById('count-metal');

        if (elStone) elStone.textContent = inv.stone;
        if (elWood) elWood.textContent = inv.wood;
        if (elWater) elWater.textContent = inv.water;
        if (elMetal) elMetal.textContent = inv.metal;
    }

    updateInventoryUI();
     window.addEventListener('gameProgressUpdated', updateMapLevelBadge);
    window.addEventListener('inventorySynced', updateMapLevelBadge);

    // --- TEMP TEST BUTTON (REMOVE BEFORE PRODUCTION) ---
    //const debugGrantBtn = document.createElement('button');
    //debugGrantBtn.id = 'debug-grant-btn';
    //debugGrantBtn.textContent = '+2 All (Test)';
    //debugGrantBtn.style.cssText = `
    //    position: fixed; top: 76px; left: 12px; z-index: 9998;
    //    padding: 8px 12px; background: #ffb703; color: #0d1b2a;
   //     border: 2px solid #0d1b2a; border-radius: 8px;
    //    font-weight: bold; font-size: 12px; cursor: pointer;
    //    box-shadow: 0 2px 6px rgba(0,0,0,0.4);
    //`;
    //document.body.appendChild(debugGrantBtn);

    //debugGrantBtn.addEventListener('click', async () => {
    //    ['stone', 'wood', 'water', 'metal'].forEach(type => {
    //        CM.grantResource(type, 2);
    //    });
    //    updateInventoryUI();
    //    window.dispatchEvent(new Event('inventorySynced'));

    //    if (statusDisplay) {
    //        statusDisplay.textContent = 'TEST: Added +2 Stone, Wood, Water & Metal';
     //       statusDisplay.style.color = '#ffb703';
    //    }

    //    if (navigator.onLine && window.GameAPI?.syncLocalInventory) {
    //        try {
    //            await window.GameAPI.syncLocalInventory(CM.getInventory(), 0);
    //        } catch (err) {
    //            console.warn('Test sync warning:', err);
    //        }
    //    }
    //});

    // ---------------------------------------------------

    // --------------------------------------------------

    // Initialise map without hardcoded bounds; bs_postcodes.geojson sets bounds dynamically
    const map = L.map('map', {
        center: [51.4545, -2.5879],
        zoom: 13,
        minZoom: 10,
        maxZoom: 19,
        maxBoundsViscosity: 1.0,
        zoomControl: false
    });

        window.GameMap = {
        focusLocation(lat, lng, zoom = 16) {
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
            // Pause GPS auto-centering so the map stays on the selected drop
            if (typeof isAutoFollow !== 'undefined') isAutoFollow = false;
            const recenterBtn = document.getElementById('recenter-btn');
            if (recenterBtn) recenterBtn.classList.remove('active');

            map.setView([lat, lng], zoom, { animate: true });
        }
    };

    if (window.TabRouter) window.TabRouter.registerMap(map);

    const tileLayer = L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '&copy; OpenStreetMap contributors'
    }).addTo(map);

    // Create a dedicated non-interactive pane for postcode borders below collectibles
    map.createPane('postcodePane');
    map.getPane('postcodePane').style.zIndex = 350;
    map.getPane('postcodePane').style.pointerEvents = 'none';

    const postcodeLabelsLayer = L.layerGroup();

    // Load BS Postcode District Boundaries (BS1 - BS49) as the single source of truth
    let bsPostcodeFeatures = [];

    function extractRings(geometry) {
        if (!geometry) return [];
        if (geometry.type === 'Polygon') return [geometry.coordinates[0]];
        if (geometry.type === 'MultiPolygon') return geometry.coordinates.map(poly => poly[0]);
        if (geometry.type === 'GeometryCollection' && Array.isArray(geometry.geometries)) {
            return geometry.geometries.flatMap(extractRings);
        }
        return [];
    }

    function isInsideBristol(latlng) {
        if (!bsPostcodeFeatures.length) return true;
        const lng = latlng.lng, lat = latlng.lat;

        for (const feature of bsPostcodeFeatures) {
            const rings = extractRings(feature.geometry);
            for (const ring of rings) {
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
        }
        return false;
    }

    Promise.all([
        fetch('assets/bs_postcodes.geojson').then(res => {
            if (!res.ok) throw new Error('Postcode GeoJSON not found');
            return res.json();
        }),
        fetch('assets/bs_outer_boundary.geojson').then(res => {
            if (!res.ok) throw new Error('Outer boundary GeoJSON not found');
            return res.json();
        })
    ])
        .then(([postcodeGeoJson, outerBoundaryGeoJson]) => {
            bsPostcodeFeatures = postcodeGeoJson.features || [];
            if (CM.setBoundaryFeatures) {
                CM.setBoundaryFeatures(bsPostcodeFeatures);
            }

            // 1. Build layers first (without .addTo(map) yet)
            const postcodeLayer = L.geoJSON(postcodeGeoJson, {
                pane: 'postcodePane',
                interactive: false,
                style: {
                    color: '#00b4d8',
                    weight: 1,
                    opacity: 0.3,
                    fill: false
                },
                onEachFeature: (feature, layer) => {
                    const code = feature.properties?.name || feature.properties?.Name || feature.properties?.postdist;
                    if (code) {
                        const center = layer.getBounds().getCenter();
                        L.marker(center, {
                            pane: 'postcodePane',
                            interactive: false,
                            icon: L.divIcon({
                                className: 'postcode-label',
                                html: `<span>${code}</span>`,
                                iconSize:[40,16],
                                iconAnchor: [20, 8]
                            })
                        }).addTo(postcodeLabelsLayer);
                    }
                }
            });

            const outerBoundaryLayer = L.geoJSON(outerBoundaryGeoJson, {
                pane: 'postcodePane',
                interactive: false,
                style: {
                    color: '#00b4d8',
                    weight: 4.5,
                    opacity: 0.9,
                    fillColor: '#00b4d8',
                    fillOpacity: 0.08
                }
            });

            // 2. Set map center & zoom from the GeoJSON bounds FIRST
            const geoBounds = outerBoundaryLayer.getBounds();
            map.fitBounds(geoBounds);
            map.setMaxBounds(geoBounds.pad(0.05));

            // 3. Now that center & zoom are set, attach tile and overlay layers
            postcodeLayer.addTo(map);
            outerBoundaryLayer.addTo(map);
            postcodeLabelsLayer.addTo(map);

            if (latestPos) {
                map.setView(latestPos, 17);
            }
        })
        .catch(err => console.warn('Postcode overlay skipped:', err));


    const collectiblesLayer = L.layerGroup().addTo(map);

function buildNodePopupHtml(node) {
    if (node.isGreenery) {
        return `<b>🪵 Wood Cache</b><br>${node.name}<br><i>Walk within 25m to claim!</i>`;
    }
    if (node.isLibrary) {
        return `<b>📜 Paper Cache</b><br>${node.name}<br><i>Walk within 25m to claim!</i>`;
    }
    if (node.isScheduled) {
        return `<b>⏰ Timed Event Cache</b><br>${node.name}<br><small>${node.scheduleLabel}</small><br><i>Walk within 25m to claim!</i>`;
    }
    if (node.isLandmark) {
        const factBlock = node.funFact
            ? `<div class="popup-fun-fact"><strong>Did you know?</strong> ${node.funFact}<br><span class="popup-attr">Source: ${node.attribution || 'OpenStreetMap'}</span></div>`
            : '';
        return `<b>🏛️ Landmark Cache</b><br>${node.name}<br><i>Walk within 25m to claim!</i>${factBlock}`;
    }
    const isGlobal = node.tier === "global";
    return `<b>❓ Mystery Cache</b><br>${isGlobal ? node.name : 'Daily Personal Spawn'}<br><i>Walk within 25m to claim!</i>`;
}

function renderAllNodes() {
    if (!map._loaded) return;
    collectiblesLayer.clearLayers();
    CM.ensureDailySpawns();
    if (refreshDisplay) {
        refreshDisplay.textContent = "Resets Midnight Local";
    }

    const visibleBounds = map.getBounds().pad(0.2);
    const currentZoom = map.getZoom();

    const queryBounds = currentZoom >= 14 ? {
        latMin: visibleBounds.getSouth(),
        latMax: visibleBounds.getNorth(),
        lngMin: visibleBounds.getWest(),
        lngMax: visibleBounds.getEast()
    } : null;

    CM.getActiveNodes(queryBounds).forEach(node => {
        if (!visibleBounds.contains([node.lat, node.lng])) return;
        if (node.tier !== "global" && currentZoom < 14) return;


        const isGlobal = node.tier === "global";
        let strokeColor = isGlobal ? '#ffb703' : '#00b4d8';
        let fillColor = isGlobal ? '#ffb703' : '#00b4d8';
        let fillOpacity = isGlobal ? 0.50 : 0.30;
        let centerEmoji = '❓'; // Default for personal & standard mystery caches

        if (node.isGreenery) {
            strokeColor = '#22c55e';
            fillColor = '#22c55e';
            fillOpacity = 0.45;
            centerEmoji = '🪵';
        } else if (node.isLandmark) {
            centerEmoji = '🏛️';
        } else if (node.isLibrary) {
            centerEmoji = '📜';
        } else if (node.isScheduled) {
            strokeColor = '#ec4899';
            fillColor = '#ec4899';
            fillOpacity = 0.55;
            centerEmoji = '⏰';
        }

        // 1. Radius circle (interactive for popup)
        L.circle([node.lat, node.lng], {
            radius: isGlobal ? GLOBAL_NODE_RADIUS : PERSONAL_NODE_RADIUS,
            color: strokeColor,
            fillColor: fillColor,
            fillOpacity: fillOpacity,
            dashArray: isGlobal ? null : '4, 4',
            weight: isGlobal ? 3 : 2
        })
        .bindPopup(buildNodePopupHtml(node))
        .addTo(collectiblesLayer);

        // 2. Centered emoji overlay (non-interactive so clicks pass through to the circle)
        L.marker([node.lat, node.lng], {
            interactive: false,
            icon: L.divIcon({
                className: '',
                html: `<div style="
                    width: 24px;
                    height: 24px;
                    display: flex;
                    align-items: center;
                    justify-content: center;
                    font-size: 15px;
                    line-height: 1;
                    text-shadow: 0 1px 3px rgba(0,0,0,0.65);
                    pointer-events: none;
                ">${centerEmoji}</div>`,
                iconSize:[24, 24],
                iconAnchor: [12, 12]
            })
        }).addTo(collectiblesLayer);
    });
}

    // Re-render visible nodes whenever the player finishes panning/zooming OR GeoJSON finishes loading
    map.on('moveend', renderAllNodes);
    window.addEventListener('osmCollectiblesLoaded', renderAllNodes);
    setInterval(renderAllNodes, 60000); // Catch midnight rollover while app stays open
    renderAllNodes();

    let nearbyNode = null;
    let playerMarker = null;
    let accuracyCircle = null;
    let claimRangeCircle = null;
    let latestPos = null;

    if (recentreBtn) {
        recentreBtn.addEventListener('click', () => {
            if (latestPos) {
                map.setView(latestPos, 17, { animate: true });
            }
        });
    }

    // Listen for authoritative inventory updates from Supabase
    window.addEventListener('inventorySynced', updateInventoryUI);

    claimBtn.addEventListener('click', () => {
        if (!nearbyNode) return;
        const claimedNode = nearbyNode;
        const style = CM.claimNode(claimedNode);

        statusDisplay.textContent = `Claimed +1 ${style.icon} ${style.label}!`;
        statusDisplay.style.color = "#4ad66d";
        nearbyNode = null;
        claimBtn.style.display = "none";

        if (window.DailiesUI) window.DailiesUI.recordCacheClaim(claimedNode);
        showClaimReveal(style);
        updateInventoryUI();
        renderAllNodes();
    });

    function checkProximity(currentPos) {
        let closest = null;
        let closestEdgeGap = Infinity;

        CM.getActiveNodes().forEach(node => {
            const centerDist = currentPos.distanceTo([node.lat, node.lng]);
            const nodeRadius = node.tier === "global" ? GLOBAL_NODE_RADIUS : PERSONAL_NODE_RADIUS;
            const maxOverlapDist = PLAYER_PULSE_RADIUS + nodeRadius;

            // True as soon as the outer edges of the two circles touch or overlap
            if (centerDist <= maxOverlapDist) {
                const edgeGap = centerDist - maxOverlapDist;
                if (edgeGap < closestEdgeGap) {
                    closest = node;
                    closestEdgeGap = edgeGap;
                }
            }
        });

        if (closest) {
            nearbyNode = closest;
            statusDisplay.textContent = `Cache in Reach: ${closest.name || 'Mystery Cache'}`;
            statusDisplay.style.color = "#ffb703";

            if (closest.isTrailKey) {
                claimBtn.textContent = `Claim Trail Key`;
            } else if (closest.isGreenery) {
                claimBtn.textContent = `Claim Wood Cache`;
            } else if (closest.isLibrary) {
                claimBtn.textContent = `Claim Paper Cache`;
            } else {
                claimBtn.textContent = `Claim Mystery Cache`;
            }
            claimBtn.style.display = "block";
        } else {
            nearbyNode = null;
            claimBtn.style.display = "none";
            statusDisplay.textContent = "GPS Connected — Exploring Bristol";
            statusDisplay.style.color = "#4ad66d";
        }
    }

    function validateMovement(currentPos, timestamp, coords) {

        // 1. Check browser mock location flag
        if (coords.mocked === true) {
            statusDisplay.style.color = "#e63946";
            statusDisplay.textContent = "Mock GPS detected. Disable spoofing to play.";
            return false;
        }

        if (lastValidFix) {
            const timeDeltaSec = (timestamp - lastValidFix.timestamp) / 1000;
            if (timeDeltaSec > 0.5) {
                const distMeters = lastValidFix.latlng.distanceTo(currentPos);
                const speedMps = distMeters / timeDeltaSec;

                // 2. Rubber-band / Teleport check
                if (speedMps > TELEPORT_SPEED_MPS && distMeters > 150) {
                    statusDisplay.style.color = "#e63946";
                    statusDisplay.textContent = "Unrealistic travel speed detected. Syncing...";
                    lastValidFix = { latlng: currentPos, timestamp };
                    return false;
                }

                // 3. 15 mph Safety Check
                if (speedMps > MAX_WALKING_SPEED_MPS && !isPassengerConfirmed) {
                    safetyOverlay.style.display = 'flex';
                } else if (speedMps <= MAX_WALKING_SPEED_MPS) {
                    isPassengerConfirmed = false; // Reset confirmation once back on foot
                }
            }
        }

        lastValidFix = { latlng: currentPos, timestamp };
        return true;
    }

    // Handle mobile browser sleep / wake cycles cleanly
    document.addEventListener('visibilitychange', async () => {
        if (document.visibilityState === 'visible') {
            renderAllNodes(); // Catch up if 4:00 PM / midnight reset passed while asleep
            lastValidFix = null; // Prevent false teleport flag on wake
            if (navigator.onLine && window.GameAPI?.flushOfflineQueue) {
                await window.GameAPI.flushOfflineQueue();
            }
            if (CM?.syncFromServer) await CM.syncFromServer();
        }
    });

    // Automatically replay offline queue the moment connection returns
    window.addEventListener('online', async () => {
        if (window.GameAPI?.flushOfflineQueue) {
            await window.GameAPI.flushOfflineQueue();
        }
    });

function handlePositionFix(pos) {
    const { latitude, longitude, accuracy } = pos.coords;
    const currentPos = L.latLng(latitude, longitude);
    latestPos = currentPos;

    // Save last known fix for instant display on next launch
    try {
        localStorage.setItem('bristol_last_gps', JSON.stringify({ lat: latitude, lng: longitude }));
    } catch {}

    if (coordDisplay) coordDisplay.textContent = `Lat: ${latitude.toFixed(5)} | Lon: ${longitude.toFixed(5)} (±${Math.round(accuracy)}m)`;
    if (recentreBtn) recentreBtn.style.display = "flex";

    const isValid = validateMovement(currentPos, pos.timestamp, pos.coords);

    if (!playerMarker) {
        accuracyCircle = L.circle(currentPos, {
            radius: accuracy,
            color: '#64748b',
            fillColor: '#64748b',
            fillOpacity: 0.08,
            weight: 1,
            dashArray: '3, 3'
        }).addTo(map);

        claimRangeCircle = L.circle(currentPos, {
            radius: PLAYER_PULSE_RADIUS,
            color: '#ffb703',
            fillColor: '#ffb703',
            fillOpacity: 0.15,
            weight: 2,
            className: 'claim-range-pulse'
        }).addTo(map);

        playerMarker = L.marker(currentPos, {
            icon: createPlayerDivIcon(),
            interactive: false,
            zIndexOffset: 1000
        }).addTo(map);

        map.setView(currentPos, 17);
    } else {
        accuracyCircle.setLatLng(currentPos).setRadius(accuracy);
        claimRangeCircle.setLatLng(currentPos);
        playerMarker.setLatLng(currentPos);
    }

    if (typeof pos.coords.heading === 'number' && !Number.isNaN(pos.coords.heading)) {
        updatePlayerHeading(pos.coords.heading);
    }

    if (isValid) {
        if (!isInsideBristol(currentPos)) {
            nearbyNode = null;
            claimBtn.style.display = "none";
            statusDisplay.textContent = "📍 You are outside Bristol (BS Postcodes). Return to Bristol to find treasures!";
            statusDisplay.style.color = "#ffb703";
        } else {
            checkProximity(currentPos);
        }
    }
}

function startGPS() {
    if (!('geolocation' in navigator)) return;
    statusDisplay.textContent = "Locating you in Bristol...";
    statusDisplay.style.color = "#ffb703";

    // 1. Fast coarse fix (Wi-Fi/Cell) — renders player icon in <0.5s
    navigator.geolocation.getCurrentPosition(
        (pos) => handlePositionFix(pos),
        () => {}, // Ignore coarse errors; watchPosition below will handle it
        { enableHighAccuracy: false, timeout: 4000, maximumAge: 60000 }
    );

    // 2. Continuous high-accuracy GPS stream for walking & claiming
    navigator.geolocation.watchPosition(
        (pos) => handlePositionFix(pos),
        (err) => {
            statusDisplay.style.color = "#e63946";
            statusDisplay.textContent = `GPS Error (${err.code}): ${err.message}`;
        },
        { enableHighAccuracy: true, timeout: 15000, maximumAge: 5000 }
    );
}

    initWelcomeSplash(() => {
        startGPS();
    });


    (async function bootCloudSync() {
        if (!window.GameAPI || !window.sb) return;

        try {
            const user = await window.GameAPI.initSession();
            if (!user) throw new Error('Anonymous sign-in returned no user');
        } catch (err) {
            if (window.showDebugError) window.showDebugError('2. Auth Session', err);
        }

        try {
            if (navigator.onLine && window.GameAPI.flushOfflineQueue) {
                await window.GameAPI.flushOfflineQueue();
            }
        } catch (err) {
            console.warn('Offline queue flush warning:', err);
        }

        try {
            if (CM?.syncFromServer) await CM.syncFromServer();
        } catch (err) {
            if (window.showDebugError) window.showDebugError('3. Inventory Sync', err);
        }

        try {
            if (window.DailiesUI?.loadScheduledContent) {
                await window.DailiesUI.loadScheduledContent();
                window.DailiesUI.render();
            }
        } catch (err) {
            if (window.showDebugError) window.showDebugError('4. Daily Schedule', err);
        }
    })();

});


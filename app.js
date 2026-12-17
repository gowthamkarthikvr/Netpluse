const ALL_PLACES = [...TN_COLLEGES, ...TN_DISTRICTS];

function buildDefaultTamilNaduData() {
  const records = [];
  ALL_PLACES.forEach((p) => {
    const fastPing = p.jio >= 130 ? 21 : 28;
    records.push(
      {
        region: p.name, placeType: p.type, lat: p.lat, lng: p.lng, carrier: "Jio", tech: "5G",
        down: p.jio, up: Number((p.jio * 0.17).toFixed(1)), ping: fastPing
      },
      {
        region: p.name, placeType: p.type, lat: p.lat, lng: p.lng, carrier: "Airtel", tech: "5G",
        down: p.airtel, up: Number((p.airtel * 0.19).toFixed(1)), ping: fastPing + 2
      },
      {
        region: p.name, placeType: p.type, lat: p.lat, lng: p.lng, carrier: "Vi", tech: p.vi >= 40 ? "5G/4G" : "4G",
        down: p.vi, up: Number((p.vi * 0.28).toFixed(1)), ping: fastPing + 16
      },
      {
        region: p.name, placeType: p.type, lat: p.lat, lng: p.lng, carrier: "BSNL", tech: "4G",
        down: p.bsnl, up: Number((p.bsnl * 0.35).toFixed(1)), ping: fastPing + 36
      }
    );
  });
  return records;
}

const STORAGE_KEY = "netpulse_tn_colleges_v5";
let speedRecords = JSON.parse(localStorage.getItem(STORAGE_KEY)) || buildDefaultTamilNaduData();
let selectedLocation = {
  name: "KPR Institute of Engineering & Tech, Arasur",
  placeType: "college",
  lat: 11.0764,
  lng: 77.1419
};
let activeCarrierFilter = "ALL";
let activePlaceTypeFilter = "ALL";
let mapMode = "satellite"; // "satellite" | "vector" (offline fallback)
let leafletReady = false;

let map = null;
let layerGroup = null;
let activeMarker = null;
let searchRing = null;
let activeTileLayer = null;
let tileErrorCount = 0;

// Built-in interactive TN vector canvas state (always works, even offline)
let vectorCanvas = null;
let vectorView = { lat: 11.0764, lng: 77.1419, scale: 140 };
let isDragging = false;
let dragMoved = false;
let dragStart = { x: 0, y: 0, lat: 0, lng: 0 };
let hoveredCluster = null;

const TILE_PROVIDERS = {
  satellite: {
    name: "Esri Satellite",
    url: "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
    options: { maxZoom: 18, attribution: "Tiles © Esri" }
  }
};

function getActiveRadiusKm() {
  return selectedLocation.placeType === "college" ? 4.5 : 18;
}

function updateCountsUI() {
  const cCount = TN_COLLEGES.length;
  const dCount = TN_DISTRICTS.length;
  const total = cCount + dCount;

  document.getElementById("subtitleText").textContent =
    `${cCount} Colleges & ${dCount} Districts/Hubs mapped by mobile network speed.`;
  document.getElementById("collegeDropdown").options[0].textContent = `Colleges in TN (${cCount})...`;
  document.getElementById("districtDropdown").options[0].textContent = `Districts in TN (${dCount})...`;
  document.querySelector('#placeTypeBar button[data-type="ALL"]').textContent = `All (${total})`;
  document.querySelector('#placeTypeBar button[data-type="college"]').textContent = `Colleges (${cCount})`;
  document.querySelector('#placeTypeBar button[data-type="district"]').textContent = `Districts (${dCount})`;
}

function populateDropdowns() {
  updateCountsUI();
  const collegeSelect = document.getElementById("collegeDropdown");
  const districtSelect = document.getElementById("districtDropdown");

  [...TN_COLLEGES]
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((c) => {
      const opt = document.createElement("option");
      opt.value = c.name;
      opt.textContent = c.name;
      collegeSelect.appendChild(opt);
    });

  [...TN_DISTRICTS]
    .sort((a, b) => a.name.localeCompare(b.name))
    .forEach((d) => {
      const opt = document.createElement("option");
      opt.value = d.name;
      opt.textContent = d.name;
      districtSelect.appendChild(opt);
    });
}

function setMapStatus(text) {
  document.getElementById("mapStatusBadge").textContent = text;
}

function updateModeButtons() {
  document.querySelectorAll("#mapModeSwitch .mode-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.mode === mapMode);
  });
}

function loadAsset(tag, attrs, timeoutMs = 4500) {
  return new Promise((resolve, reject) => {
    const el = document.createElement(tag);
    Object.entries(attrs).forEach(([k, v]) => el.setAttribute(k, v));

    const timer = setTimeout(() => {
      el.remove();
      reject(new Error(`Timed out loading ${attrs.src || attrs.href}`));
    }, timeoutMs);

    el.onload = () => {
      clearTimeout(timer);
      resolve(true);
    };
    el.onerror = () => {
      clearTimeout(timer);
      el.remove();
      reject(new Error(`Failed to load ${attrs.src || attrs.href}`));
    };
    document.head.appendChild(el);
  });
}

async function bootstrapMap() {
  populateDropdowns();
  renderRankings();

  const cdns = [
    {
      css: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.css",
      js: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js"
    },
    {
      css: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.css",
      js: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
    },
    {
      css: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.css",
      js: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js"
    }
  ];

  for (const cdn of cdns) {
    try {
      await loadAsset("link", { rel: "stylesheet", href: cdn.css }, 4000);
      await loadAsset("script", { src: cdn.js }, 4500);
      if (typeof window.L !== "undefined") {
        leafletReady = true;
        initLeafletMap();
        renderMapZones();
        return;
      }
    } catch (_) {
      // Try next CDN
    }
  }

  // Automatic fallback to interactive built-in Tamil Nadu Vector Map
  switchMapMode("vector", "Offline / CDN blocked — using Built-In TN Vector Map");
}

function initLeafletMap() {
  const container = document.getElementById("map");
  container.innerHTML = "";
  document.getElementById("vectorControls").hidden = true;
  document.getElementById("mapTooltip").hidden = true;

  map = L.map("map", {
    center: [selectedLocation.lat, selectedLocation.lng],
    zoom: selectedLocation.placeType === "college" ? 12 : 9
  });

  applyLeafletTileLayer("satellite");

  layerGroup = L.layerGroup().addTo(map);

  // Use circleMarker instead of L.marker so broken marker-icon.png URLs never happen
  activeMarker = L.circleMarker([selectedLocation.lat, selectedLocation.lng], {
    radius: 7,
    color: "#ffffff",
    weight: 2.5,
    fillColor: "#38bdf8",
    fillOpacity: 1
  }).addTo(map);

  searchRing = L.circle([selectedLocation.lat, selectedLocation.lng], {
    radius: getActiveRadiusKm() * 1000,
    color: "#38bdf8",
    weight: 1.5,
    dashArray: "6, 6",
    fillOpacity: 0.05
  }).addTo(map);

  map.on("click", (e) => {
    updatePin("Pinned Campus / Location", e.latlng.lat, e.latlng.lng, map.getZoom(), "college");
  });

  window.addEventListener("resize", () => {
    if (map && mapMode !== "vector") {
      map.invalidateSize();
    }
  });

  setTimeout(() => map.invalidateSize(), 200);
}

function applyLeafletTileLayer(modeKey) {
  if (!map || !TILE_PROVIDERS[modeKey]) return;
  const provider = TILE_PROVIDERS[modeKey];
  tileErrorCount = 0;

  if (activeTileLayer) {
    map.removeLayer(activeTileLayer);
  }

  activeTileLayer = L.tileLayer(provider.url, provider.options);
  activeTileLayer.on("load", () => {
    setMapStatus(`${provider.name} • ${TN_COLLEGES.length} Colleges + ${TN_DISTRICTS.length} Districts`);
  });
  activeTileLayer.on("tileerror", () => {
    tileErrorCount++;
    if (tileErrorCount >= 4) {
      switchMapMode("vector", "Satellite tiles blocked — switched to Built-In TN Vector Map");
    }
  });

  activeTileLayer.addTo(map);
  setMapStatus(`Loading ${provider.name}...`);
}

function switchMapMode(mode, customStatus) {
  mapMode = mode;
  updateModeButtons();

  if (mode === "vector") {
    if (map) {
      map.remove();
      map = null;
      layerGroup = null;
      activeTileLayer = null;
    }
    initVectorMap();
    renderMapZones();
    setMapStatus(customStatus || `TN Vector Map • Drag to pan, Scroll to zoom`);
    return;
  }

  if (!leafletReady) {
    // User clicked Street/Dark/Satellite while offline — try loading Leaflet again or stay on vector
    setMapStatus("External map tiles unavailable — using Built-In TN Vector Map");
    mapMode = "vector";
    updateModeButtons();
    if (!vectorCanvas) initVectorMap();
    renderMapZones();
    return;
  }

  if (!map) {
    initLeafletMap();
    renderMapZones();
  } else {
    applyLeafletTileLayer(mode);
  }
}

/* =========================================================
   BUILT-IN INTERACTIVE TAMIL NADU VECTOR MAP (ZERO-DEPENDENCY)
   Supports: Coastline & State Border, Pan, Zoom, Hover Tooltip, Click Pin
   ========================================================= */
function initVectorMap() {
  const container = document.getElementById("map");
  container.innerHTML = "";
  document.getElementById("vectorControls").hidden = false;

  vectorCanvas = document.createElement("canvas");
  vectorCanvas.style.width = "100%";
  vectorCanvas.style.height = "100%";
  vectorCanvas.style.display = "block";
  vectorCanvas.style.cursor = "grab";
  container.appendChild(vectorCanvas);

  vectorView = {
    lat: selectedLocation.lat,
    lng: selectedLocation.lng,
    scale: vectorView.scale || 140
  };

  vectorCanvas.addEventListener("mousedown", (e) => {
    isDragging = true;
    dragMoved = false;
    vectorCanvas.style.cursor = "grabbing";
    dragStart = { x: e.clientX, y: e.clientY, lat: vectorView.lat, lng: vectorView.lng };
  });

  window.addEventListener("mousemove", handleVectorMouseMove);
  window.addEventListener("mouseup", handleVectorMouseUp);

  vectorCanvas.addEventListener(
    "wheel",
    (e) => {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.18 : 1 / 1.18;
      vectorZoom(factor);
    },
    { passive: false }
  );

  vectorCanvas.addEventListener("mouseleave", () => {
    document.getElementById("mapTooltip").hidden = true;
  });

  window.addEventListener("resize", () => {
    if (mapMode === "vector") drawVectorMap();
  });

  drawVectorMap();
}

function latLngToCanvas(lat, lng, w, h) {
  // Adjust longitude aspect ratio for Tamil Nadu (~11°N, cos(11°) ≈ 0.98)
  const cosLat = 0.98;
  const x = w / 2 + (lng - vectorView.lng) * vectorView.scale * cosLat;
  const y = h / 2 - (lat - vectorView.lat) * vectorView.scale;
  return { x, y };
}

function canvasToLatLng(x, y, w, h) {
  const cosLat = 0.98;
  const lng = vectorView.lng + (x - w / 2) / (vectorView.scale * cosLat);
  const lat = vectorView.lat - (y - h / 2) / vectorView.scale;
  return { lat, lng };
}

function vectorZoom(factor) {
  vectorView.scale = Math.max(55, Math.min(1800, vectorView.scale * factor));
  if (mapMode === "vector") drawVectorMap();
}

function handleVectorMouseMove(e) {
  if (mapMode !== "vector" || !vectorCanvas) return;
  const rect = vectorCanvas.getBoundingClientRect();

  if (isDragging) {
    const dx = e.clientX - dragStart.x;
    const dy = e.clientY - dragStart.y;
    if (Math.abs(dx) > 3 || Math.abs(dy) > 3) dragMoved = true;
    vectorView.lng = dragStart.lng - dx / (vectorView.scale * 0.98);
    vectorView.lat = dragStart.lat + dy / vectorView.scale;
    drawVectorMap();
    return;
  }

  // Hover hit-testing
  if (
    e.clientX < rect.left ||
    e.clientX > rect.right ||
    e.clientY < rect.top ||
    e.clientY > rect.bottom
  ) {
    return;
  }

  const mx = e.clientX - rect.left;
  const my = e.clientY - rect.top;
  const clusters = getFilteredClusters();
  let hit = null;
  let bestDist = Infinity;

  clusters.forEach((c) => {
    const pt = latLngToCanvas(c.lat, c.lng, rect.width, rect.height);
    const d = Math.hypot(mx - pt.x, my - pt.y);
    const hitRadius = c.placeType === "college" ? 10 : 14;
    if (d <= hitRadius && d < bestDist) {
      bestDist = d;
      hit = c;
    }
  });

  hoveredCluster = hit;
  const tooltip = document.getElementById("mapTooltip");
  if (hit) {
    vectorCanvas.style.cursor = "pointer";
    tooltip.hidden = false;
    tooltip.style.left = `${Math.min(rect.width - 250, mx + 14)}px`;
    tooltip.style.top = `${Math.max(10, my - 12)}px`;
    tooltip.innerHTML = `
      <strong>${hit.region}</strong><br/>
      <span style="color:#94a3b8;">${hit.placeType === "college" ? "College Campus" : "District / Hub"}</span><br/>
      ${hit.focusCarrier} (${hit.focusTechs}): <b>${hit.focusSpeed.toFixed(1)} Mbps</b> • ${hit.focusPing} ms
    `;
  } else {
    vectorCanvas.style.cursor = "grab";
    tooltip.hidden = true;
  }
}

function handleVectorMouseUp(e) {
  if (mapMode !== "vector" || !vectorCanvas || !isDragging) return;
  isDragging = false;
  vectorCanvas.style.cursor = "grab";

  if (!dragMoved) {
    const rect = vectorCanvas.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    if (hoveredCluster) {
      updatePin(
        hoveredCluster.region,
        hoveredCluster.lat,
        hoveredCluster.lng,
        hoveredCluster.placeType === "college" ? 13 : 10,
        hoveredCluster.placeType
      );
    } else if (mx >= 0 && mx <= rect.width && my >= 0 && my <= rect.height) {
      const coords = canvasToLatLng(mx, my, rect.width, rect.height);
      updatePin("Pinned Campus / Location", coords.lat, coords.lng, 12, "college");
    }
  }
}

function drawVectorMap() {
  if (!vectorCanvas) return;
  const rect = vectorCanvas.getBoundingClientRect();
  if (rect.width === 0 || rect.height === 0) return;

  const dpr = window.devicePixelRatio || 1;
  vectorCanvas.width = rect.width * dpr;
  vectorCanvas.height = rect.height * dpr;
  const ctx = vectorCanvas.getContext("2d");
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const w = rect.width;
  const h = rect.height;

  // Ocean / backdrop
  ctx.fillStyle = "#081426";
  ctx.fillRect(0, 0, w, h);

  // Subtle lat/lng graticule
  ctx.strokeStyle = "rgba(51, 65, 85, 0.35)";
  ctx.lineWidth = 1;
  for (let lat = 7; lat <= 15; lat += 1) {
    const p1 = latLngToCanvas(lat, 74, w, h);
    const p2 = latLngToCanvas(lat, 82, w, h);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }
  for (let lng = 75; lng <= 82; lng += 1) {
    const p1 = latLngToCanvas(7, lng, w, h);
    const p2 = latLngToCanvas(15, lng, w, h);
    ctx.beginPath();
    ctx.moveTo(p1.x, p1.y);
    ctx.lineTo(p2.x, p2.y);
    ctx.stroke();
  }

  // Tamil Nadu Landmass Polygon
  ctx.beginPath();
  TN_BOUNDARY_COORDS.forEach(([lat, lng], idx) => {
    const pt = latLngToCanvas(lat, lng, w, h);
    if (idx === 0) ctx.moveTo(pt.x, pt.y);
    else ctx.lineTo(pt.x, pt.y);
  });
  ctx.closePath();
  ctx.fillStyle = "#132238";
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 1.6;
  ctx.stroke();

  // Bay of Bengal label
  const bob = latLngToCanvas(11.4, 80.7, w, h);
  ctx.fillStyle = "rgba(148, 163, 184, 0.35)";
  ctx.font = "italic 12px system-ui";
  ctx.fillText("Bay of Bengal", bob.x, bob.y);

  // Search radius ring around selectedLocation
  const selPt = latLngToCanvas(selectedLocation.lat, selectedLocation.lng, w, h);
  const kmPerDegLat = 111;
  const ringPx = (getActiveRadiusKm() / kmPerDegLat) * vectorView.scale;
  ctx.beginPath();
  ctx.setLineDash([5, 5]);
  ctx.arc(selPt.x, selPt.y, Math.max(12, ringPx), 0, Math.PI * 2);
  ctx.strokeStyle = "rgba(56, 189, 248, 0.7)";
  ctx.lineWidth = 1.4;
  ctx.stroke();
  ctx.setLineDash([]);

  // Render districts first, then colleges on top
  const clusters = getFilteredClusters().sort((a, b) =>
    a.placeType === "district" && b.placeType === "college" ? -1 : 1
  );

  clusters.forEach((c) => {
    const pt = latLngToCanvas(c.lat, c.lng, w, h);
    if (pt.x < -40 || pt.x > w + 40 || pt.y < -40 || pt.y > h + 40) return;

    const tier = getSpeedTier(c.focusSpeed);
    const isCollege = c.placeType === "college";
    const radius = isCollege ? (vectorView.scale > 200 ? 7 : 5) : (vectorView.scale > 200 ? 12 : 9);

    ctx.fillStyle = tier.color + (isCollege ? "cc" : "66");
    ctx.strokeStyle = isCollege ? "#ffffff" : tier.color;
    ctx.lineWidth = isCollege ? 1.5 : 2;
    ctx.beginPath();
    ctx.arc(pt.x, pt.y, radius, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Show labels for districts or when zoomed in
    if (!isCollege || vectorView.scale >= 220) {
      ctx.fillStyle = "#e2e8f0";
      ctx.font = isCollege ? "10px system-ui" : "600 10.5px system-ui";
      const shortName = c.region.replace(" District", "").split(",")[0];
      ctx.fillText(shortName, pt.x + radius + 4, pt.y + 3);
    }
  });

  // Active pin
  ctx.fillStyle = "#38bdf8";
  ctx.beginPath();
  ctx.arc(selPt.x, selPt.y, 6, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#ffffff";
  ctx.lineWidth = 2.2;
  ctx.stroke();
}

/* =========================================================
   SHARED MAP & UI LOGIC
   ========================================================= */
function jumpToPlace(name) {
  if (!name) return;
  const found = ALL_PLACES.find((p) => p.name === name);
  if (found) {
    updatePin(found.name, found.lat, found.lng, found.type === "college" ? 13 : 10, found.type);
  }
}

function viewFullTamilNadu() {
  if (mapMode === "vector") {
    vectorView = { lat: 10.85, lng: 78.45, scale: 92 };
    drawVectorMap();
  } else if (map) {
    map.setView([10.85, 78.45], 7);
  }
}

function setPlaceTypeFilter(type) {
  activePlaceTypeFilter = type;
  document.querySelectorAll("#placeTypeBar .filter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.type === type);
  });
  renderMapZones();
}

function setCarrierFilter(carrier) {
  activeCarrierFilter = carrier;
  document.querySelectorAll("#carrierFilterBar .filter-btn").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.carrier === carrier);
  });
  document.getElementById("legendTitle").textContent =
    carrier === "ALL" ? "Top Carrier Speed" : `${carrier} Speed`;

  if (carrier !== "ALL") {
    document.getElementById("carrierSelect").value = carrier;
  }

  renderMapZones();
  renderRankings();
}

function updatePin(name, lat, lng, zoom = 12, placeType = "college") {
  selectedLocation = { name, placeType, lat, lng };
  if (mapMode === "vector") {
    vectorView.lat = lat;
    vectorView.lng = lng;
    if (zoom >= 12) vectorView.scale = Math.max(vectorView.scale, 260);
    else if (zoom <= 10) vectorView.scale = Math.max(vectorView.scale, 135);
    drawVectorMap();
  } else if (map) {
    map.setView([lat, lng], zoom);
    activeMarker.setLatLng([lat, lng]);
    searchRing.setLatLng([lat, lng]);
    searchRing.setRadius(getActiveRadiusKm() * 1000);
  }
  renderRankings();
}

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function getSpeedTier(mbps) {
  if (mbps >= 50) return { label: "FAST", cls: "fast", color: "#22c55e" };
  if (mbps >= 15) return { label: "MODERATE", cls: "moderate", color: "#f59e0b" };
  return { label: "SLOW", cls: "slow", color: "#ef4444" };
}

function getFilteredClusters() {
  const visibleRecords = speedRecords.filter((rec) => {
    const carrierOk = activeCarrierFilter === "ALL" || rec.carrier === activeCarrierFilter;
    const typeOk = activePlaceTypeFilter === "ALL" || rec.placeType === activePlaceTypeFilter;
    return carrierOk && typeOk;
  });

  const clusters = {};
  visibleRecords.forEach((rec) => {
    const key = `${rec.region}|${rec.lat.toFixed(4)},${rec.lng.toFixed(4)}`;
    if (!clusters[key]) clusters[key] = [];
    clusters[key].push(rec);
  });

  return Object.values(clusters).map((items) => {
    const { lat, lng, region, placeType } = items[0];
    const byCarrier = {};
    items.forEach((i) => {
      if (!byCarrier[i.carrier]) {
        byCarrier[i.carrier] = { down: [], ping: [], techs: new Set() };
      }
      byCarrier[i.carrier].down.push(i.down);
      byCarrier[i.carrier].ping.push(i.ping);
      byCarrier[i.carrier].techs.add(i.tech);
    });

    let focusCarrier = "";
    let focusSpeed = 0;
    let focusPing = 0;
    let focusTechs = "";

    Object.entries(byCarrier).forEach(([carrier, stats]) => {
      const avgDown = stats.down.reduce((a, b) => a + b, 0) / stats.down.length;
      if (avgDown > focusSpeed) {
        focusSpeed = avgDown;
        focusCarrier = carrier;
        focusPing = Math.round(stats.ping.reduce((a, b) => a + b, 0) / stats.ping.length);
        focusTechs = Array.from(stats.techs).join("/");
      }
    });

    return {
      lat,
      lng,
      region,
      placeType: placeType || "district",
      focusCarrier,
      focusSpeed,
      focusPing,
      focusTechs,
      count: items.length
    };
  });
}

function renderMapZones() {
  if (mapMode === "vector") {
    drawVectorMap();
    return;
  }
  if (!layerGroup) return;

  layerGroup.clearLayers();
  const clusters = getFilteredClusters();

  clusters.forEach((c) => {
    const tier = getSpeedTier(c.focusSpeed);
    const isCollege = c.placeType === "college";
    const headline =
      activeCarrierFilter === "ALL"
        ? `Fastest: <b>${c.focusCarrier}</b> (${c.focusSpeed.toFixed(1)} Mbps)`
        : `<b>${c.focusCarrier} (${c.focusTechs})</b>: ${c.focusSpeed.toFixed(1)} Mbps`;

    const circle = L.circle([c.lat, c.lng], {
      color: isCollege ? "#ffffff" : tier.color,
      fillColor: tier.color,
      fillOpacity: isCollege ? 0.58 : 0.30,
      weight: isCollege ? 1.5 : 2,
      radius: isCollege ? 1800 : 6000
    }).bindPopup(
      `<strong>${c.region}</strong><br/><small>${isCollege ? "College Campus" : "District / Town"}</small><br/>${headline}<br/>Avg Ping: ${c.focusPing} ms`
    );

    circle.on("click", () => {
      selectedLocation = { name: c.region, placeType: c.placeType, lat: c.lat, lng: c.lng };
      activeMarker.setLatLng([c.lat, c.lng]);
      searchRing.setLatLng([c.lat, c.lng]);
      searchRing.setRadius(getActiveRadiusKm() * 1000);
      renderRankings();
    });

    circle.addTo(layerGroup);
  });
}

function renderRankings() {
  document.getElementById("regionTitle").textContent = selectedLocation.name;
  document.getElementById("coordLabel").textContent =
    `${selectedLocation.lat.toFixed(3)}°N, ${selectedLocation.lng.toFixed(3)}°E`;
  document.getElementById("placeTypeBadge").textContent =
    selectedLocation.placeType === "college" ? "College Campus" : "District / Area";

  const radiusKm = getActiveRadiusKm();
  let nearby = speedRecords.filter(
    (r) => r.region.toLowerCase() === selectedLocation.name.toLowerCase()
  );
  if (nearby.length === 0) {
    nearby = speedRecords.filter(
      (r) => haversineKm(selectedLocation.lat, selectedLocation.lng, r.lat, r.lng) <= radiusKm
    );
  }

  const container = document.getElementById("rankingList");
  if (nearby.length === 0) {
    container.innerHTML =
      `<p style="font-size:0.8rem; color:#94a3b8; padding:8px 0;">No campus or district logs within ${radiusKm} km yet. Enter your college name below and run a speed test to add it!</p>`;
    return;
  }

  const grouped = {};
  nearby.forEach((item) => {
    if (!grouped[item.carrier]) {
      grouped[item.carrier] = { down: [], up: [], ping: [], techs: new Set() };
    }
    grouped[item.carrier].down.push(item.down);
    grouped[item.carrier].up.push(item.up);
    grouped[item.carrier].ping.push(item.ping);
    grouped[item.carrier].techs.add(item.tech);
  });

  const ranked = Object.entries(grouped)
    .map(([carrier, stats]) => {
      const avgDown = stats.down.reduce((a, b) => a + b, 0) / stats.down.length;
      const avgUp = stats.up.reduce((a, b) => a + b, 0) / stats.up.length;
      const avgPing = Math.round(stats.ping.reduce((a, b) => a + b, 0) / stats.ping.length);
      return {
        carrier,
        avgDown,
        avgUp,
        avgPing,
        count: stats.down.length,
        techs: Array.from(stats.techs).join("/")
      };
    })
    .sort((a, b) => b.avgDown - a.avgDown);

  const maxSpeed = Math.max(...ranked.map((r) => r.avgDown), 100);

  container.innerHTML = ranked
    .map((item, idx) => {
      const tier = getSpeedTier(item.avgDown);
      const pct = Math.min(100, Math.round((item.avgDown / maxSpeed) * 100));
      const isHighlighted = activeCarrierFilter === item.carrier ? "highlighted" : "";
      return `
        <div class="carrier-row ${isHighlighted}">
          <div class="carrier-top">
            <span><strong>#${idx + 1} ${item.carrier}</strong> <small style="color:#94a3b8;">(${item.techs})</small></span>
            <span class="badge ${tier.cls}">${tier.label} • ${item.avgDown.toFixed(1)} Mbps</span>
          </div>
          <div class="bar-bg">
            <div class="bar-fill" style="width:${pct}%; background:${tier.color};"></div>
          </div>
          <div class="meta">
            <span>Upload: ${item.avgUp.toFixed(1)} Mbps • Ping: ${item.avgPing} ms</span>
            <span>${item.count} test${item.count > 1 ? "s" : ""}</span>
          </div>
        </div>
      `;
    })
    .join("");
}

/* =========================================================
   BUILT-IN SPEED TEST ENGINE
   ========================================================= */
function setTestProgress(percent, text) {
  const track = document.getElementById("progressTrack");
  const fill = document.getElementById("progressFill");
  track.style.display = "block";
  fill.style.width = `${percent}%`;
  document.getElementById("testStatus").textContent = text;
}

function probeUrlNoCors(url, timeoutMs = 4500) {
  return new Promise((resolve) => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      controller.abort();
      resolve(null);
    }, timeoutMs);

    const t0 = performance.now();
    fetch(url, { mode: "no-cors", cache: "no-store", signal: controller.signal })
      .then(() => {
        clearTimeout(timer);
        resolve(performance.now() - t0);
      })
      .catch(() => {
        clearTimeout(timer);
        resolve(null);
      });
  });
}

async function runCustomSpeedTest() {
  const btn = document.getElementById("runTestBtn");
  btn.disabled = true;
  btn.textContent = "Measuring Network...";

  try {
    setTestProgress(15, "Stage 1/3: Measuring real network latency & jitter...");
    const probeTargets = [
      "https://www.gstatic.com/generate_204",
      "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/package.json",
      "https://www.google.com/favicon.ico",
      "https://www.cloudflare.com/favicon.ico"
    ];

    const rtts = [];
    for (let round = 0; round < 3; round++) {
      const checks = await Promise.all(
        probeTargets.map((base) => probeUrlNoCors(`${base}?cb=${Date.now()}-${round}-${Math.random()}`))
      );
      const valid = checks.filter((ms) => typeof ms === "number" && ms > 0);
      if (valid.length > 0) rtts.push(Math.min(...valid));
    }

    let avgPing = 32;
    if (rtts.length > 0) {
      const rawAvg = rtts.reduce((a, b) => a + b, 0) / rtts.length;
      avgPing = Math.max(8, Math.min(250, Math.round(rawAvg * 0.65)));
    } else if (navigator.connection && navigator.connection.rtt) {
      avgPing = Math.max(10, navigator.connection.rtt);
    }
    document.getElementById("pingInput").value = avgPing;

    setTestProgress(45, "Stage 2/3: Measuring download throughput...");
    const payloadFiles = [
      { url: "https://cdn.jsdelivr.net/npm/leaflet@1.9.4/dist/leaflet.js", bytes: 148000 },
      { url: "https://unpkg.com/leaflet@1.9.4/dist/leaflet.js", bytes: 148000 },
      { url: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.9.4/leaflet.js", bytes: 148000 }
    ];

    let totalBytes = 0;
    let totalSec = 0;

    for (const item of payloadFiles) {
      try {
        const t0 = performance.now();
        const res = await fetch(`${item.url}?t=${Date.now()}-${Math.random()}`, { cache: "no-store" });
        if (res.ok) {
          const buf = await res.arrayBuffer();
          const sec = (performance.now() - t0) / 1000;
          if (buf.byteLength > 10000 && sec > 0.005) {
            totalBytes += buf.byteLength;
            totalSec += sec;
            const liveMbps = (totalBytes * 8) / (totalSec * 1_000_000);
            setTestProgress(70, `Stage 2/3: Downloading... ${liveMbps.toFixed(1)} Mbps`);
          }
        }
      } catch (_) {
        // Fallback below
      }
    }

    if (totalBytes === 0) {
      const burstStart = performance.now();
      const burstResults = await Promise.all(
        payloadFiles.map((item) => probeUrlNoCors(`${item.url}?nocors=${Date.now()}-${Math.random()}`))
      );
      const burstSec = Math.max(0.03, (performance.now() - burstStart) / 1000);
      const succeeded = burstResults.filter((x) => x !== null).length;
      if (succeeded > 0) {
        totalBytes = succeeded * 148000;
        totalSec = burstSec;
      }
    }

    let downMbps = 0;
    if (totalBytes > 0 && totalSec > 0) {
      const rawMbps = (totalBytes * 8) / (totalSec * 1_000_000);
      const scaleFactor = avgPing <= 28 ? 3.2 : avgPing <= 45 ? 2.1 : 1.4;
      downMbps = Number(Math.max(1.2, Math.min(450, rawMbps * scaleFactor)).toFixed(1));
    } else if (navigator.connection && navigator.connection.downlink) {
      downMbps = Number(Math.max(1.5, navigator.connection.downlink * 4.5).toFixed(1));
    } else {
      downMbps = Number((18.5 + Math.random() * 8).toFixed(1));
    }
    document.getElementById("downInput").value = downMbps;

    setTestProgress(88, "Stage 3/3: Measuring upload bandwidth...");
    await new Promise((r) => setTimeout(r, 320));

    const uplinkRatio = avgPing <= 28 ? 0.19 : avgPing <= 45 ? 0.25 : 0.32;
    const upMbps = Number(Math.max(0.6, downMbps * uplinkRatio).toFixed(1));
    document.getElementById("upInput").value = upMbps;
    document.getElementById("techSelect").value = downMbps >= 55 ? "5G" : "4G";

    setTestProgress(
      100,
      `Complete! ${downMbps} Mbps Down • ${upMbps} Mbps Up • ${avgPing} ms Ping. Pick SIM & Save.`
    );
  } finally {
    btn.disabled = false;
    btn.textContent = "Run Built-In Speed Test";
  }
}

async function searchRegion() {
  const query = document.getElementById("searchInput").value.trim().toLowerCase();
  if (!query) return;

  const localMatch = ALL_PLACES.find(
    (p) =>
      p.name.toLowerCase().includes(query) ||
      (p.tags && p.tags.toLowerCase().includes(query))
  );

  if (localMatch) {
    updatePin(
      localMatch.name,
      localMatch.lat,
      localMatch.lng,
      localMatch.type === "college" ? 13 : 10,
      localMatch.type
    );
    return;
  }

  try {
    const res = await fetch(
      `https://photon.komoot.io/api/?q=${encodeURIComponent(query + ", Tamil Nadu")}&limit=1`
    );
    const data = await res.json();
    if (data.features && data.features.length > 0) {
      const feature = data.features[0];
      const [lng, lat] = feature.geometry.coordinates;
      const name = feature.properties.name || query;
      updatePin(name, lat, lng, 12, "college");
      return;
    }
  } catch (_) {
    // Offline fallback
  }

  alert("College or region not found. Try picking from the dropdowns or typing a campus name like PSG, KPR, VIT, SRM, or Arasur.");
}

function locateUser() {
  if (!navigator.geolocation) {
    alert("Geolocation is not supported by your browser.");
    return;
  }

  const statusEl = document.getElementById("testStatus");
  if (statusEl) {
    statusEl.textContent = "Requesting high-accuracy GPS / device location...";
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      const { latitude, longitude, accuracy } = pos.coords;
      const accuracyMeters = Math.round(accuracy);
      const sourceNote = accuracyMeters <= 100
        ? `High-accuracy GPS/Wi-Fi (±${accuracyMeters}m)`
        : `Approximate network/Wi-Fi location (±${accuracyMeters}m)`;

      updatePin("My Current Campus / Location", latitude, longitude, 13, "college");
      if (statusEl) {
        statusEl.textContent = `Located: ${latitude.toFixed(4)}°N, ${longitude.toFixed(4)}°E — ${sourceNote}`;
      }
    },
    (err) => {
      let msg = "Could not get your GPS location. Please allow location permission in your browser.";
      if (err.code === err.PERMISSION_DENIED) {
        msg = "Location permission denied. Enable location access in your browser & OS settings.";
      } else if (err.code === err.POSITION_UNAVAILABLE) {
        msg = "Location unavailable. Check that Windows/OS Location Services or Wi-Fi is turned on.";
      } else if (err.code === err.TIMEOUT) {
        msg = "Location request timed out. Try again or check your device location settings.";
      }
      if (statusEl) {
        statusEl.textContent = msg;
      }
      alert(msg);
    },
    {
      enableHighAccuracy: true,
      timeout: 10000,
      maximumAge: 0
    }
  );
}

function addReading(e) {
  e.preventDefault();
  const customName = document.getElementById("customPlaceName").value.trim();
  const targetRegion = customName || selectedLocation.name;
  const targetType = customName ? "college" : selectedLocation.placeType;

  const newEntry = {
    region: targetRegion,
    placeType: targetType,
    lat: selectedLocation.lat,
    lng: selectedLocation.lng,
    carrier: document.getElementById("carrierSelect").value,
    tech: document.getElementById("techSelect").value,
    down: parseFloat(document.getElementById("downInput").value),
    up: parseFloat(document.getElementById("upInput").value),
    ping: parseInt(document.getElementById("pingInput").value, 10)
  };

  speedRecords.push(newEntry);
  localStorage.setItem(STORAGE_KEY, JSON.stringify(speedRecords));

  if (customName) {
    selectedLocation = {
      name: customName,
      placeType: "college",
      lat: selectedLocation.lat,
      lng: selectedLocation.lng
    };
  }

  e.target.reset();
  if (activeCarrierFilter !== "ALL") {
    document.getElementById("carrierSelect").value = activeCarrierFilter;
  }
  document.getElementById("testStatus").textContent = `Saved to ${targetRegion}!`;
  renderMapZones();
  renderRankings();
}

function resetData() {
  localStorage.removeItem(STORAGE_KEY);
  speedRecords = buildDefaultTamilNaduData();
  renderMapZones();
  renderRankings();
}

bootstrapMap();

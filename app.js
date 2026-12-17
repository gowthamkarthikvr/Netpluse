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

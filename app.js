const ALL_PLACES = [...TN_COLLEGES, ...TN_DISTRICTS];

function buildDefaultTamilNaduData() {
    alert("Geolocation is not supported by your browser.");
    return;
  }

  const statusEl = document.getElementById("testStatus");
  if (statusEl) {
    statusEl.textContent = "Requesting high-accuracy GPS / device location...";
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      updatePin("My Current Campus / Location", pos.coords.latitude, pos.coords.longitude, 13, "college");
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
    () => {
      alert("Could not get your GPS location. Please allow location permission in your browser.");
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
}const ALL_PLACES = [...TN_COLLEGES, ...TN_DISTRICTS];

function buildDefaultTamilNaduData() {
    alert("Geolocation is not supported by your browser.");
    return;
  }

  const statusEl = document.getElementById("testStatus");
  if (statusEl) {
    statusEl.textContent = "Requesting high-accuracy GPS / device location...";
  }

  navigator.geolocation.getCurrentPosition(
    (pos) => {
      updatePin("My Current Campus / Location", pos.coords.latitude, pos.coords.longitude, 13, "college");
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
    () => {
      alert("Could not get your GPS location. Please allow location permission in your browser.");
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

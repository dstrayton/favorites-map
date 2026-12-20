import { savePin, loadPins, deletePin, importPins } from "./storage.js";

const map = L.map("map").setView([39.4143, -77.4105], 12);

// Recolor the simple Positron geometry with a warm, restrained palette.
async function initializeBasemap() {
  const response = await fetch("https://tiles.openfreemap.org/styles/positron");
  if (!response.ok) throw new Error("The map style could not be loaded.");
  const style = await response.json();
  style.layers.forEach(layer => {
    const tag = `${layer.id} ${layer["source-layer"] || ""}`.toLowerCase();
    const paint = layer.paint ||= {};
    if (layer.type === "background") paint["background-color"] = "#faf7ef";
    if (layer.type === "fill") {
      if (/water/.test(tag)) paint["fill-color"] = "#c7dfe3";
      else if (/park|wood|forest|grass|landcover|landuse/.test(tag)) paint["fill-color"] = "#e5ebd8";
      else if (/building/.test(tag)) paint["fill-color"] = "#eeeade";
      else paint["fill-color"] = "#f5f1e7";
    }
    if (layer.type === "line") {
      if (/water/.test(tag)) paint["line-color"] = "#c7dfe3";
      else if (/boundary/.test(tag)) paint["line-color"] = "#d5d3c7";
      else if (/transportation|road|highway|motorway/.test(tag)) {
        if (/rail|ferry/.test(tag)) paint["line-color"] = "#dedbd2";
        else if (/motorway|trunk|primary|secondary|tertiary/.test(tag))
          paint["line-color"] = /casing/.test(tag) ? "#f3e4b5" : "#f5d889";
        else paint["line-color"] = /casing/.test(tag) ? "#eae6d9" : "#fffdf7";
      }
    }
    if (layer.type === "symbol" && paint["text-color"] !== undefined) {
      paint["text-color"] = "#586b72";
      paint["text-halo-color"] = "#faf8f1";
    }
  });
  L.maplibreGL({
    style,
    attribution: '<a href="https://openfreemap.org/">OpenFreeMap</a> &copy; <a href="https://openmaptiles.org/">OpenMapTiles</a> Data from <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  }).addTo(map);
}
initializeBasemap().catch(err => {
  console.error(err);
  alert("The basemap could not load. Check your internet connection and refresh. Your saved pins are unchanged.");
});

async function loadExistingPins() {
  const savedPins = loadPins();
  savedPins.forEach((pin) => addPinToMap(pin));
}

loadExistingPins().catch((err) => {
  console.error(err);
  alert("Your saved pins could not be loaded. Browser storage may be unavailable or damaged. Your existing data has not been overwritten.");
});

function createPinIcon(category) {
  const colorClass = category === "food" ? "pin-food" : "pin-activity";
  return L.divIcon({
    className: "",
    html: `<div class="custom-pin ${colorClass}"><span>${category === "food" ? "F" : "A"}</span></div>`,
    iconSize: [36, 36],
    iconAnchor: [18, 36],
  });
}

function escapeHTML(value) {
  const el = document.createElement("span");
  el.textContent = String(value ?? "");
  return el.innerHTML;
}
let pendingLatLng = null;
let selectedCategory = null;
let selectedRating = 0;

const modal = document.getElementById("pin-modal");
const closeModalBtn = document.getElementById("close-modal");
const saveBtn = document.getElementById("save-pin-btn");
const catButtons = document.querySelectorAll(".cat-btn");
const stars = document.querySelectorAll(".star");

const floatingAddBtn = document.getElementById("floating-add-pin-btn");
const addressInput = document.getElementById("pin-address");
const findAddressBtn = document.getElementById("find-address-btn");
const addressStatus = document.getElementById("address-status");
const suggestionsBox = document.getElementById("address-suggestions");

floatingAddBtn.addEventListener("click", () => {
  pendingLatLng = null;
  openModal();
});
addressInput.addEventListener("input", () => {
  pendingLatLng = null;
  addressStatus.textContent = "";
  addressStatus.className = "";
  hideSuggestions();
});

function showSuggestions(results) {
  if (results.length === 0) {
    hideSuggestions();
    return;
  }

  suggestionsBox.innerHTML = results
    .map(
      (r, i) => `<div class="suggestion-item" data-index="${i}">${escapeHTML(r.display_name)}</div>`
    )
    .join("");

  suggestionsBox.classList.add("visible");

  suggestionsBox.querySelectorAll(".suggestion-item").forEach((el, i) => {
    el.addEventListener("click", () => {
      const chosen = results[i];
      addressInput.value = chosen.display_name;
      pendingLatLng = { lat: parseFloat(chosen.lat), lng: parseFloat(chosen.lon) };
      addressStatus.textContent = `✓ Located: ${chosen.display_name}`;
      addressStatus.className = "found";
      hideSuggestions();
    });
  });
}

function hideSuggestions() {
  suggestionsBox.classList.remove("visible");
  suggestionsBox.innerHTML = "";
}

// Hide dropdown if clicking elsewhere in the modal
document.addEventListener("click", (e) => {
  if (!e.target.closest("#address-wrapper")) {
    hideSuggestions();
  }
});

// User-triggered search only; no autocomplete requests.
const searchCache = new Map();
let lastSearchAt = 0;
let searchVersion = 0;
findAddressBtn.addEventListener("click", async () => {
  const query = addressInput.value.trim();
  if (!query || findAddressBtn.disabled) return;
  const version = ++searchVersion;
  pendingLatLng = null;
  hideSuggestions();
  addressStatus.textContent = "Searching...";
  addressStatus.className = "";
  findAddressBtn.disabled = true;
  try {
    let results = searchCache.get(query);
    if (!results) {
      await new Promise(resolve => setTimeout(resolve, Math.max(0, 1100 - (Date.now() - lastSearchAt))));
      lastSearchAt = Date.now();
      const url = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(query)}&limit=5`;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`Address search failed: ${res.status}`);
      results = await res.json();
      searchCache.set(query, results);
    }
    if (version !== searchVersion || addressInput.value.trim() !== query || modal.classList.contains("hidden")) return;
    addressStatus.textContent = results.length ? "Choose an address below." : "Address not found. Try being more specific.";
    addressStatus.className = results.length ? "" : "error";
    showSuggestions(results);
  } catch (err) {
    console.error(err);
    if (version === searchVersion && addressInput.value.trim() === query) {
      addressStatus.textContent = "Could not search that address. Please try again.";
      addressStatus.className = "error";
    }
  } finally {
    findAddressBtn.disabled = false;
  }
});
addressInput.addEventListener("keydown", (event) => {
  if (event.key === "Enter") {
    event.preventDefault();
    findAddressBtn.click();
  }
});

function openModal() {
  modal.classList.remove("hidden");
}

function closeModal() {
  modal.classList.add("hidden");
  resetForm();
}

function resetForm() {
  searchVersion++;
  pendingLatLng = null;
  document.getElementById("pin-name").value = "";
  document.getElementById("pin-description").value = "";
  document.getElementById("pin-photos").value = "";
  document.getElementById("pin-address").value = "";
  addressStatus.textContent = "";
  addressStatus.className = "";
  hideSuggestions();
  selectedCategory = null;
  selectedRating = 0;
  catButtons.forEach((b) => b.classList.remove("selected"));
  stars.forEach((s) => s.classList.remove("selected"));
}

closeModalBtn.addEventListener("click", closeModal);

// Category selection
catButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    catButtons.forEach((b) => b.classList.remove("selected"));
    btn.classList.add("selected");
    selectedCategory = btn.dataset.category;
  });
});

// Star rating selection
stars.forEach((star) => {
  star.addEventListener("click", () => {
    selectedRating = parseInt(star.dataset.value);
    stars.forEach((s) => {
      s.classList.toggle("selected", s.dataset.value <= selectedRating);
    });
  });
});

// Save pin
saveBtn.addEventListener("click", async () => {
  const name = document.getElementById("pin-name").value.trim();
  const description = document.getElementById("pin-description").value.trim();

  if (!pendingLatLng) {
    alert("Please find an address first.");
    return;
  }
  if (!name || !selectedCategory) {
    alert("Please add a name and pick a category.");
    return;
  }

  const pin = {
    lat: pendingLatLng.lat,
    lng: pendingLatLng.lng,
    name,
    category: selectedCategory,
    rating: selectedRating,
    description,
  };

  saveBtn.textContent = "Saving...";
  saveBtn.disabled = true;

  try {
    const id = await savePin(pin);
    addPinToMap({ ...pin, id });
    closeModal();
  } catch (err) {
    console.error(err);
    alert("Could not save this pin. Browser storage may be full or blocked. Export your pins as a backup.");
  }

  saveBtn.textContent = "Save Pin";
  saveBtn.disabled = false;
});

function addPinToMap(pin) {
  const marker = L.marker([pin.lat, pin.lng], {
    icon: createPinIcon(pin.category),
  }).addTo(map);

  const rating = Math.max(0, Math.min(5, Math.trunc(Number(pin.rating) || 0)));
  const starsDisplay = "★".repeat(rating) + "☆".repeat(5 - rating);

  marker.bindPopup(`
    <strong>${escapeHTML(pin.name)}</strong><br/>
    ${starsDisplay}<br/>
    ${escapeHTML(pin.description)}<br/>
    <button class="delete-pin-btn" data-id="${pin.id}">Delete</button>
  `);

  marker.on("popupopen", () => {
    const btn = marker.getPopup().getElement().querySelector(".delete-pin-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        if (!confirm(`Delete "${pin.name}"?`)) return;
        btn.disabled = true;
        try {
          await deletePin(pin.id);
          map.removeLayer(marker);
        } catch (err) {
          console.error(err);
          alert("Could not delete this pin. Please try again.");
        } finally {
          btn.disabled = false;
        }
      });
    }
  });
}
// Backups are downloaded files; importing merges without deleting existing pins.
function showStorageError(err) {
  console.error(err);
  alert(err.message || "Could not access browser storage.");
}
document.getElementById("export-pins").addEventListener("click", () => {
  try {
    const data = {version: 1, exportedAt: new Date().toISOString(), pins: loadPins()};
    const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], {type:"application/json"}));
    const link = document.createElement("a");
    link.href = url;
    link.download = `favorites-${new Date().toISOString().slice(0,10)}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (err) { showStorageError(err); }
});
const importFile = document.getElementById("import-file");
document.getElementById("import-pins").addEventListener("click", () => importFile.click());
importFile.addEventListener("change", async () => {
  try {
    const file = importFile.files[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) throw new Error("Choose a backup smaller than 10 MB.");
    importPins(JSON.parse(await file.text()));
    location.reload();
  } catch (err) { showStorageError(err); }
  finally { importFile.value = ""; }
});
document.getElementById("load-repo-pins").addEventListener("click", async (event) => {
  const button = event.currentTarget;
  button.disabled = true;
  try {
    const res = await fetch(new URL("../pins.json", import.meta.url), {cache:"no-store"});
    if (!res.ok) throw new Error("Could not load pins.json from this site.");
    const data = await res.json();
    const list = Array.isArray(data) ? data : data.pins;
    if (Array.isArray(list) && list.length === 0) {
      alert("No repository pins yet. Export your pins, rename the file pins.json, and upload it to the root of your GitHub repository.");
      return;
    }
    importPins(data);
    location.reload();
  } catch (err) { showStorageError(err); }
  finally { button.disabled = false; }
});
// Refresh if another tab changes this browser's saved data.
window.addEventListener("storage", (event) => {
  const key = `favorites-map:v1:${new URL("../", import.meta.url).pathname}`;
  if (event.key === key) location.reload();
});

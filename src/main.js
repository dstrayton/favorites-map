import { savePin, updatePin, loadPins, deletePin, importPins, initializeCloud, onCloudChange,
  getUser, refreshCloudPins, readOldBrowserPins, signIn, signOut } from "./storage.js?v=mobile-2";

const placeRecords = new Map();
let activeFilter = "all";
let nearbyCenter = null;
const nearbyRadiusMeters = 16093.44;

const map = L.map("map").setView([39.4143, -77.4105], 12);

// Position is displayed on the map only and never saved as a place.
let currentLocation = null;
let locationDot = null;
let locationWatch = null;
let hasMovedMap = false;
let appMovingMap = false;
let didCenterOnLocation = false;
map.on("dragstart zoomstart", () => { if (!appMovingMap) hasMovedMap = true; });
function receiveLocation(position, forceCenter = false) {
  currentLocation = {lat:position.coords.latitude, lng:position.coords.longitude};
  if (locationDot) locationDot.setLatLng(currentLocation);
  else locationDot = L.circleMarker(currentLocation, {
    radius:8, color:"#ffffff", weight:3, fillColor:"#3c8bf2", fillOpacity:1,
    className:"my-location-dot",
  }).addTo(map).bindTooltip("Your approximate location");
  document.getElementById("location-status").textContent = "Your location";
  if (forceCenter || (!didCenterOnLocation && !hasMovedMap)) {
    appMovingMap = true;
    map.setView(currentLocation, 13);
    appMovingMap = false;
  }
  didCenterOnLocation = true;
}
function locationFailed() {
  if (locationDot) { map.removeLayer(locationDot); locationDot = null; }
  currentLocation = null;
  document.getElementById("location-status").textContent = "Location unavailable · nearby uses map center";
}
function startLocationWatch() {
  if (!navigator.geolocation || locationWatch !== null || document.hidden) return;
  locationWatch = navigator.geolocation.watchPosition(position => receiveLocation(position), locationFailed,
    {enableHighAccuracy:true, maximumAge:30000, timeout:15000});
}
function requestLocation(forceCenter = false) {
  if (!navigator.geolocation) { locationFailed(); return; }
  document.getElementById("location-status").textContent = "Finding your location…";
  navigator.geolocation.getCurrentPosition(position => {
    receiveLocation(position, forceCenter); startLocationWatch();
  }, locationFailed, {enableHighAccuracy:true, maximumAge:30000, timeout:15000});
}
document.getElementById("locate-me").addEventListener("click", () => requestLocation(true));
document.addEventListener("visibilitychange", () => {
  if (document.hidden && locationWatch !== null) {
    navigator.geolocation.clearWatch(locationWatch); locationWatch = null;
  } else if (!document.hidden && currentLocation) startLocationWatch();
});
requestLocation();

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

// Inline SVG icons stay crisp at every size and need no image downloads.
function placeVisual(pin) {
  if (pin.category === "activity") return {label:"Activity", theme:"activity", drawing:'<path d="m4 19 7-14 9 14H4Z"/><path d="m8 11 3 3 3-3"/><circle cx="18" cy="5" r="2"/>'};
  if (pin.meal === "breakfast") return {label:"Breakfast", theme:"breakfast", drawing:'<path d="M4 9h12v6a5 5 0 0 1-5 5H9a5 5 0 0 1-5-5V9Z"/><path d="M16 10h2a3 3 0 0 1 0 6h-2M8 3v3m4-3v3M3 22h15"/>'};
  if (pin.meal === "lunch") return {label:"Lunch", theme:"lunch", drawing:'<path d="M3 10a9 7 0 0 1 18 0H3Zm0 4h18M4 18h16v3H4Z"/><path d="m4 14 4 2 4-2 4 2 4-2M9 6h.01M14 5h.01"/>'};
  if (pin.meal === "dinner") return {label:"Dinner", theme:"dinner", drawing:'<circle cx="12" cy="12" r="6"/><path d="M2 3v6m3-6v6M2 7h3M3.5 9v12M21 3v18m0-18c-3 3-3 8 0 8"/>'};
  return {label:"Food", theme:"food", drawing:'<path d="M4 3v6m3-6v6M4 7h3M5.5 9v12M19 3v18m0-18c-4 3-4 8 0 8"/>'};
}
function placeIcon(pin) {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${placeVisual(pin).drawing}</svg>`;
}
function createPinIcon(pin) {
  const visual = placeVisual(pin);
  return L.divIcon({
    className: "favorite-marker",
    html: `<div class="spot-marker ${visual.theme}"><span>${placeIcon(pin)}</span></div>`,
    iconSize: [42, 48],
    iconAnchor: [21, 46],
    popupAnchor: [0, -48],
  });
}

function escapeHTML(value) {
  const el = document.createElement("span");
  el.textContent = String(value ?? "");
  return el.innerHTML;
}
let editingPinId = null;
let pendingLatLng = null;
let selectedCategory = null;
let selectedMeal = null;

const modal = document.getElementById("pin-modal");
const closeModalBtn = document.getElementById("close-modal");
const saveBtn = document.getElementById("save-pin-btn");
const catButtons = document.querySelectorAll(".cat-btn");

const floatingAddBtn = document.getElementById("floating-add-pin-btn");
const addressInput = document.getElementById("pin-address");
const findAddressBtn = document.getElementById("find-address-btn");
const addressStatus = document.getElementById("address-status");
const suggestionsBox = document.getElementById("address-suggestions");

floatingAddBtn.addEventListener("click", () => {
  resetForm();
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

let previousFocus = null;
function openModal() {
  previousFocus = document.activeElement;
  modal.classList.remove("hidden");
  document.getElementById("topbar").inert = true;
  document.getElementById("map-container").inert = true;
  addressInput.focus();
}

function closeModal() {
  modal.classList.add("hidden");
  document.getElementById("topbar").inert = false;
  document.getElementById("map-container").inert = false;
  resetForm();
  previousFocus?.focus();
}
modal.addEventListener("keydown", event => {
  if (event.key === "Escape" && !saveBtn.disabled) { event.preventDefault(); closeModal(); }
  if (event.key !== "Tab") return;
  const focusable = [...modal.querySelectorAll('button:not(:disabled), input:not(:disabled), textarea, [tabindex="0"]')].filter(el => el.getClientRects().length);
  const first = focusable[0], last = focusable.at(-1);
  if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
  else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
});

function resetForm() {
  editingPinId = null;
  document.getElementById("add-spot-title").textContent = "Add a Spot";
  document.getElementById("address-requirement").textContent = "Required";
  saveBtn.innerHTML = 'Save my spot <span aria-hidden="true">↗</span>';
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
  selectedMeal = null;
  document.getElementById("meal-options").hidden = true;
  document.querySelectorAll('input[name="meal"]').forEach(input => input.checked = false);
  catButtons.forEach((b) => { b.classList.remove("selected"); b.setAttribute("aria-pressed", "false"); });
}

closeModalBtn.addEventListener("click", closeModal);

// Category selection
catButtons.forEach((btn) => {
  btn.addEventListener("click", () => {
    catButtons.forEach((b) => { b.classList.remove("selected"); b.setAttribute("aria-pressed", "false"); });
    btn.classList.add("selected");
    btn.setAttribute("aria-pressed", "true");
    selectedCategory = btn.dataset.category;
    document.getElementById("meal-options").hidden = selectedCategory !== "food";
  });
});

document.querySelectorAll('input[name="meal"]').forEach(input => {
  input.addEventListener("change", () => { selectedMeal = input.value || null; });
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
    meal: selectedCategory === "food" ? selectedMeal : null,
    description,
  };

  saveBtn.textContent = "Saving…";
  closeModalBtn.disabled = true;
  saveBtn.disabled = true;

  try {
    if (editingPinId) await updatePin(editingPinId, pin);
    else await savePin(pin);
    closeModal();
  } catch (err) {
    console.error(err);
    alert(`This spot was not confirmed saved. ${err.message || "Check your connection and try again."}`);
  }

  saveBtn.innerHTML = `${editingPinId ? 'Save changes' : 'Save my spot'} <span aria-hidden="true">↗</span>`;
  closeModalBtn.disabled = false;
  saveBtn.disabled = false;
});

function addPinToMap(pin) {
  const marker = L.marker([pin.lat, pin.lng], {
    icon: createPinIcon(pin),
    title: `${pin.name} · ${placeVisual(pin).label}`,
    alt: pin.name,
  }).addTo(map);


  const visual = placeVisual(pin);
  marker.bindPopup(`
    <article class="spot-popup ${visual.theme}">
      <div class="popup-heading">
        <span class="popup-icon">${placeIcon(pin)}</span>
        <div><span class="popup-category">${visual.label}</span>
          <h2>${escapeHTML(pin.name)}</h2>
        </div>
      </div>
      <p class="popup-description">${escapeHTML(pin.description || "A favorite worth coming back to.")}</p>
      <div class="popup-footer"><span>Saved to My Spots</span>
        <div class="popup-actions"><button class="edit-pin-btn" type="button">Edit spot</button>
        <button class="delete-pin-btn" type="button">Delete</button></div>
      </div>
    </article>
  `, {className:"favorite-popup", maxWidth:340, minWidth:250, autoPanPaddingTopLeft: [20, 85], autoPanPaddingBottomRight: [20, 115]});

  placeRecords.set(pin.id, {pin, marker});
  renderPlaces();

  marker.on("popupopen", () => {
    marker.getPopup().getElement().querySelector(".edit-pin-btn").addEventListener("click", () => editExistingPin(pin.id));
    const btn = marker.getPopup().getElement().querySelector(".delete-pin-btn");
    if (btn) {
      btn.addEventListener("click", async () => {
        if (!confirm(`Delete "${pin.name}"?`)) return;
        btn.disabled = true;
        try {
          await deletePin(pin.id);
          map.removeLayer(marker);
          placeRecords.delete(pin.id);
          renderPlaces();
        } catch (err) {
          console.error(err);
          alert(`Deletion was not confirmed. ${err.message || "Please try again."}`);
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
  alert(err.message || "Could not reach Supabase. Check your connection and sign-in.");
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
    if (!confirm("Import these pins into your private cloud collection? Existing IDs will be kept. Importing an old backup can bring back previously deleted spots.")) return;
    await importPins(JSON.parse(await file.text()));
  } catch (err) { showStorageError(err); }
  finally { importFile.value = ""; }
});
// Apply the bottom filters to map markers; no collection sidebar.
function renderPlaces() {
  let shown = 0;
  for (const {pin, marker} of placeRecords.values()) {
    const nearby = !nearbyCenter || distanceMeters(nearbyCenter, pin) <= nearbyRadiusMeters;
    const matches = nearby && (activeFilter === "all" || pin.category === activeFilter);
    if (matches) { if (!map.hasLayer(marker)) marker.addTo(map); shown++; }
    else if (map.hasLayer(marker)) map.removeLayer(marker);
  }
  const status = document.getElementById("map-filter-status");
  status.textContent = !getUser() ? "Sign in to see your places." : nearbyCenter ?
    `${shown} saved ${activeFilter === "food" ? "food spots" : "activities"} within 10 miles of ${currentLocation ? "you" : "map center"}` :
    `${shown} saved ${shown === 1 ? "spot" : "spots"}`;
}
function clearNearby() {
  nearbyCenter = null; activeFilter = "all";
  document.getElementById("show-all").setAttribute("aria-pressed", "true");
  document.querySelectorAll(".map-filter-dock button:not(#show-all)").forEach(button => button.setAttribute("aria-pressed", "false"));
  renderPlaces();
}
document.getElementById("show-all").addEventListener("click", clearNearby);
function editExistingPin(id) {
  const pin = placeRecords.get(id)?.pin;
  if (!pin) return;
  map.closePopup();
  resetForm();
  editingPinId = pin.id;
  pendingLatLng = {lat:pin.lat, lng:pin.lng};
  selectedCategory = pin.category;
  selectedMeal = pin.meal || null;
  document.getElementById("pin-name").value = pin.name;
  document.getElementById("pin-description").value = pin.description;
  document.getElementById("add-spot-title").textContent = "Edit a Spot";
  document.getElementById("address-requirement").textContent = "Search only to move this pin";
  addressStatus.textContent = "✓ Keeping the existing location. Search for a new address to move it.";
  addressStatus.className = "found";
  catButtons.forEach(button => {
    const selected = button.dataset.category === pin.category;
    button.classList.toggle("selected", selected);
    button.setAttribute("aria-pressed", String(selected));
  });
  document.getElementById("meal-options").hidden = pin.category !== "food";
  document.querySelectorAll('input[name="meal"]').forEach(input => input.checked = input.value === (selectedMeal || ""));
  saveBtn.innerHTML = 'Save changes <span aria-hidden="true">↗</span>';
  openModal();
  document.getElementById("pin-name").focus();
}
L.control.zoom({position:"bottomright"}).addTo(map);
map.zoomControl.remove();

document.querySelector('[data-category="food"] .category-illustration').innerHTML = placeIcon({category:"food"});
document.querySelector('[data-category="activity"] .category-illustration').innerHTML = placeIcon({category:"activity"});
document.querySelectorAll('.meal-choices input').forEach(input => {
  const art = document.createElement("span");
  art.className = "meal-art";
  art.innerHTML = placeIcon({category:"food", meal:input.value});
  const box = input.nextElementSibling;
  box.firstChild.remove();
  box.prepend(art);
});

function distanceMeters(a, b) {
  const radians = value => value * Math.PI / 180;
  const lat = radians(b.lat - a.lat), lng = radians(b.lng - a.lng);
  const term = Math.sin(lat / 2) ** 2 + Math.cos(radians(a.lat)) * Math.cos(radians(b.lat)) * Math.sin(lng / 2) ** 2;
  return 6371000 * 2 * Math.atan2(Math.sqrt(Math.min(1, term)), Math.sqrt(Math.max(0, 1 - term)));
}
function showNearby(category) {
  const center = currentLocation || map.getCenter();
  nearbyCenter = {lat:center.lat, lng:center.lng};
  activeFilter = category;
  document.getElementById("show-all").setAttribute("aria-pressed", "false");
  document.getElementById("nearby-food").setAttribute("aria-pressed", String(category === "food"));
  document.getElementById("nearby-activity").setAttribute("aria-pressed", String(category === "activity"));
  appMovingMap = true;
  map.setView([nearbyCenter.lat, nearbyCenter.lng], 11);
  appMovingMap = false;
  renderPlaces();
}
document.getElementById("nearby-food").addEventListener("click", () => showNearby("food"));
document.getElementById("nearby-activity").addEventListener("click", () => showNearby("activity"));

// Cloud synchronization replaces local/GitHub pin loading. Nothing is uploaded
// from old storage without an explicit import action.
let cloudRefreshBusy = false;
let cloudMutationBusy = false;
function paintCloudPins() {
  const latest = new Map(loadPins().map(pin => [pin.id, pin]));
  for (const [id, record] of placeRecords) {
    if (!latest.has(id) || JSON.stringify(record.pin) !== JSON.stringify(latest.get(id))) {
      map.removeLayer(record.marker);
      placeRecords.delete(id);
    }
  }
  for (const [id, pin] of latest) if (!placeRecords.has(id)) addPinToMap(pin);
  renderPlaces();
}
function updateAccountUI(user) {
  document.getElementById("account-panel").hidden = !!user;
  document.getElementById("account-email").textContent = user?.email || "Sign in to your private collection.";
  for (const id of ["floating-add-pin-btn", "refresh-cloud", "export-pins", "import-pins", "migrate-pins", "sign-out"])
    document.getElementById(id).disabled = !user;
  if (!user) {
    document.getElementById("cloud-sync-note").textContent = "Sign in to sync your places.";
    if (!modal.classList.contains("hidden")) closeModal();
  }
}
async function refreshVisibleCollection() {
  if (!getUser() || cloudRefreshBusy || cloudMutationBusy || document.hidden) return;
  cloudRefreshBusy = true;
  try { await refreshCloudPins(); }
  catch (err) { console.warn("Cloud refresh failed:", err); }
  finally { cloudRefreshBusy = false; }
}
onCloudChange(event => {
  if (event.type === "auth") {
    updateAccountUI(event.user);
    // Defer work until Supabase's synchronous auth callback has returned.
    if (event.user) setTimeout(refreshVisibleCollection, 0);
  }
  if (event.type === "data") paintCloudPins();
  if (event.type === "status") {
    const note = document.getElementById("cloud-sync-note");
    note.textContent = event.message;
    document.getElementById("map-cloud-status").textContent = event.error ? "Cloud unavailable · Check Account & backups" : event.message;
  }
});
document.getElementById("sign-in-form").addEventListener("submit", async event => {
  event.preventDefault();
  const button = document.getElementById("sign-in-submit");
  const message = document.getElementById("sign-in-message");
  button.disabled = true; message.textContent = "Signing in…";
  try {
    await signIn(document.getElementById("sign-in-email").value.trim(), document.getElementById("sign-in-password").value);
    document.getElementById("sign-in-password").value = "";
    message.textContent = "";
    await refreshVisibleCollection();
  } catch (err) { message.textContent = err.message || "Sign-in failed. Try again."; }
  finally { button.disabled = false; }
});
document.getElementById("sign-out").addEventListener("click", () => signOut().catch(showStorageError));
document.getElementById("refresh-cloud").addEventListener("click", refreshVisibleCollection);
document.getElementById("migrate-pins").addEventListener("click", async event => {
  const button = event.currentTarget;
  try {
    const pins = readOldBrowserPins();
    if (!pins.length) { alert("No pins from the old version were found in this browser. Use Import backup to cloud to import an exported JSON file instead."); return; }
    if (!confirm(`Import ${pins.length} old browser pins into your signed-in account? Do this once for migration. Old pins deleted from the cloud could be brought back if you repeat this.`)) return;
    cloudMutationBusy = true; button.disabled = true;
    await importPins(pins);
    alert("Your old pins are now in Supabase. Sign in with the same account on your other device.");
  } catch (err) { showStorageError(err); }
  finally { cloudMutationBusy = false; button.disabled = !getUser(); }
});
window.addEventListener("focus", refreshVisibleCollection);
window.addEventListener("online", refreshVisibleCollection);
document.addEventListener("visibilitychange", () => { if (!document.hidden) refreshVisibleCollection(); });
setInterval(refreshVisibleCollection, 30000);
renderPlaces();
initializeCloud().then(user => {
  updateAccountUI(user);
  document.getElementById("sign-in-submit").disabled = false;
  document.getElementById("sign-in-message").textContent = "Use the account you created in Supabase.";
  return refreshVisibleCollection();
}).catch(err => {
  updateAccountUI(null);
  document.getElementById("sign-in-message").textContent = err.message;
  document.getElementById("cloud-sync-note").textContent = err.message;
  document.getElementById("map-cloud-status").textContent = "Supabase setup needed · See Account & backups";
});

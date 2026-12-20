# My Favorite Spots — GitHub Pages

A personal map with food/activity pins, star ratings, descriptions, address search, and a warm pastel basemap. No Firebase, Node.js, npm, build step, or API keys.

## Publish

1. Create a GitHub repository. A public repository works with GitHub Free.
2. Upload the CONTENTS of this folder to the repository root: `index.html`, `src/`, `pins.json`, and the accompanying files. Do not upload the ZIP itself or leave index.html inside another folder.
3. Commit the files to `main`.
4. Open repository **Settings → Pages**.
5. Under **Build and deployment**, choose **Deploy from a branch**.
6. Select **main** and **/(root)**, then **Save**.
7. Open the published URL shown in Pages settings when deployment finishes. A project URL usually looks like `https://YOUR-USERNAME.github.io/YOUR-REPOSITORY/`.

If replacing an old version, remove the old Firebase files and package files. No original project files are required. Relative asset paths support both project sites and account homepages.

## How saving works

Pins save automatically in localStorage in the current browser. They survive ordinary refreshes and browser restarts. They do NOT automatically sync between devices, browsers, private sessions, or local preview and the deployed site. Clearing site data can erase pins. Other people opening your website do not see your browser's pins.

Click **Export pins** regularly to download a JSON backup. Click **Import backup** on another device to import that file. Import merges new IDs and leaves existing IDs unchanged; it does not delete existing pins or overwrite them. If storage is full or blocked, save/import/delete displays an error instead of claiming success. Keep a backup outside the browser.

### Optional: keep a snapshot on GitHub

1. Click **Export pins**.
2. Rename the downloaded JSON file to `pins.json`.
3. Replace `pins.json` in the repository root and commit the change.
4. Wait for Pages to publish the update.
5. On your other device, open the site and click **Load GitHub pins**.

This is a manual snapshot, not automatic synchronization. Load GitHub pins merges new IDs; it will not mirror deletions or overwrite an existing ID. To carry a deletion between devices, delete the pin there too. Browser additions never write to GitHub automatically.

IMPORTANT: pins.json on the published site is publicly accessible. Only upload places/descriptions you are comfortable publishing. For private automatic cross-device saving, use an authenticated database in a future version. Never put GitHub access tokens in public JavaScript or a public repository.

## Local preview

Open this folder in VS Code. Install Live Server by Ritwick Dey, right-click index.html, and choose Open with Live Server. Do not open via file://. No npm commands are required.

## Map and address search

The map uses a custom warm palette over OpenFreeMap Positron, MapLibre GL JS, and Leaflet. Internet and a browser with WebGL are required. Libraries load from public CDNs. Map data attribution remains visible.

Address lookup uses your previously selected Nominatim public service. Enter an address, click Find (or Enter), and choose a result. Public-service policy prohibits autocomplete; this version sends searches only on explicit action, caches results for the session, and spaces requests at least 1.1 seconds apart. This setup is intended for one user's occasional searches, not a multiuser service. Policy: https://operations.osmfoundation.org/policies/nominatim/

Photos are still unimplemented. The disabled photo picker is labeled accordingly. This version is a web app, without offline map support or a PWA service worker. You can bookmark the published URL on your phone.

## Files

- index.html: page and CDN references
- src/main.js: map, form, address search, backups
- src/storage.js: validated browser storage and import merging
- src/style.css: styling
- pins.json: optional public snapshot (starts empty)
- .nojekyll: static Pages publishing

References: https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site

## Updating an existing site

Replace index.html and the src folder with this version. Keep your existing pins.json if you previously uploaded a snapshot. Keep the same repository URL to retain access to browser-saved pins. The palette update does not change storage keys.

## Header and sidebar update

Adds a cream My Spots header without a tagline, backup dropdown, live saved-place cards, search, Food/Activity filters, and a collapsible mobile list. Selecting a card centers its marker and opens the popup. Filters apply to both cards and markers. The basemap style, marker designs and storage format are unchanged. No sample pins are included.

## Meal types and new pins

When adding a Food pin, optionally choose Breakfast, Lunch, or Dinner. The marker, sidebar badge, and popup use a matching inline SVG illustration and accent color (coffee cup, burger, or dinner plate). Activity pins use a mountain illustration. Existing food pins remain general Food pins. Meal types persist in browser storage and export/import/GitHub snapshots. Search also matches meal labels. Existing pins cannot yet be edited in place; to change a meal on an old pin, add its replacement before deleting the old pin.

Upgrade by replacing index.html and src/. Keep your existing pins.json. Basemap colors and the browser storage key are unchanged.

## Add a Spot form refresh

The form now matches the cream/coral design, with illustrated category cards, optional meal tiles, accessible star buttons, a photo coming-soon card and a coral Save my spot button. Keyboard focus stays inside the dialog; Escape closes it and returns focus. Photo uploads remain unimplemented. Replace index.html and src/; keep pins.json. The basemap and storage format are unchanged.

## Location and nearby saved places

On opening, the site asks the browser for location permission. If allowed, it centers near you; if denied, unavailable, or timed out, it stays in Frederick. A late location result will not recenter the map after you have moved it. Location requests require HTTPS (provided by GitHub Pages) or localhost. Coordinates are used for the map view/filter and are not saved to pin storage.

Nearby food and Nearby activities show only saved pins within 10 miles, measured in a straight line, of your detected location. If unavailable they use the map center at the time you click. They clear the search field. All/Food/Activities clear the distance filter. These buttons do not discover unsaved businesses.

## Rating-free interface

Star ratings are removed from the form, sidebar cards, and popups. New pins do not require or save a rating. Existing backups containing ratings still import, and legacy rating fields are retained but are never displayed. The dialog heading is simply Add a Spot. Replace index.html and src/; preserve pins.json.

## Automatic GitHub loading (latest behavior)

On every visit or refresh, locally saved pins appear first. The site then fetches pins.json from the published site, merges previously unseen IDs into browser storage, and adds those pins without reloading the page. It still works with the browser's saved pins if the request fails or times out. The backup menu shows the last result and a Refresh GitHub pins button for a manual retry.

You still need to export pins and upload pins.json to GitHub to publish new favorites from another device. This is import-only: automatic loading does not upload browser changes, mirror deletions, or replace existing IDs. When uploading an updated snapshot, export from a device that has the complete collection. Pins in the published JSON are public.

Upgrade: replace index.html and src/ on GitHub. KEEP your existing pins.json; do not replace it with the empty template in this ZIP. Wait for Pages to publish, then refresh the site on your phone.

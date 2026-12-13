# Arena – interactive 3D headphone showcase

Plain HTML, CSS and JavaScript. Three.js is bundled in `vendor/`, so nothing is downloaded except the two web fonts (the page falls back to system fonts offline).

## Run it
The browser can't load a 3D model from a double-clicked file, so serve the folder:

    cd arena-showcase
    python3 -m http.server 8000

Then open http://localhost:8000 (or use `npx serve` if you prefer Node).

## Files
- `index.html` – structure and copy
- `style.css` – layout and type
- `app.js` – scene, camera presets, controls
- `arena.glb` – your model, unmodified (only recentred in the scene)

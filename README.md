# Bhool Bhulaiya

A dark 3D maze game for Android (landscape). Veer carries a lantern through the catacombs under Kaalgarh fort, leaves chalk marks, and escapes before the lamp oil runs out. This build has Chapter 1, Level 1.

- `web/`: the game (three.js, runs offline). Open `web/index.html` through any local web server to play it in a browser.
- `android/`: a full-screen WebView app that bundles `web/`.
- `.github/workflows/build-apk.yml`: builds `BhoolBhulaiya-level1.apk` on every push to `main` (Actions tab → latest run → Artifacts).

Controls: drag on the left half to walk, swipe on the right half to look, tap Chalk to mark the wall in front or beside you, tap Hint for the compass.

Art: story panels, backgrounds and demons made with Gemini by the author; stone textures generated for this project; character, lantern and chalk models supplied by the author.

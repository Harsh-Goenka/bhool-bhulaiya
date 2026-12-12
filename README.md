# Bhool Bhulaiya

A dark 3D maze game for Android (landscape). Veer carries a lantern through the catacombs under Kaalgarh fort, leaves chalk marks, and escapes before the lamp oil runs out. This build has Chapter 1, Level 1.

- `web/`: the game (three.js, runs offline). Open `web/index.html` through any local web server to play it in a browser.
- `android/`: a full-screen WebView app that bundles `web/`.
- `.github/workflows/build-apk.yml`: builds `BhoolBhulaiya-level1.apk` on every push to `main` (Actions tab → latest run → Artifacts).

Controls: drag on the left half to walk, swipe on the right half to look, tap Chalk to mark the wall in front or beside you, tap Hint for the compass.

Art: story panels, backgrounds and demons made with Gemini by the author; stone textures generated for this project; character, lantern and chalk models supplied by the author.

## Roadmap (agreed with Harsh)

**Traps, from Level 2: one new trap per level**
- Fall-down pit: jump over it or die.
- Secret locked room with a hidden password.
- Arrow-shooting wall: duck or slide under the arrows.
- Add jump, duck and slide controls as each trap needs them.

**Exit hall in every level**
- A grand hall with a grand gate to the next level.
- The hall's centrepiece is either a huge painting or a big modelled statue (godly, demonic or eerie creature, or a fantasy animal).
- A treasure chest is there in some levels and not in others.
- The win popup shows after the gate opens.
- Level 1 is done (painting: The Drowned King). Statues still to model in Blender.

**Riddles**
- Each level has one riddle rule.
- Level 1: Moon's Fire, which is built.
- Still to build in the maze: the other 6 rules (skull gaze, lying chalk arrows, weeping stones, broken arches, painted eyes, quiet way).

**Level generator fix**
- Some generated exits are not on the outer edge (levels 6, 9, 15, 17, 18, 19). Move them to the edge so the hall fits.

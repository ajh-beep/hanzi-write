# Hanzi Write — web version

The main version of Hanzi Write, running in any phone browser. It has moved well past the iPhone (Swift) version:
the Today tab, Words tab, streak and history, mixed review, listening (tone drill and listening sentence tasks), short readings,
the adaptive review schedule (FSRS-style memory model) and the extra sentence words exist only here. Everything happens on the device:
sentences are generated locally and progress is saved in that browser (Settings → Copy backup code moves it).

## Files

- `index.html` — the page for self-hosting (installable, works offline after the first visit).
- `artifact.html` — the same app without the page wrapper, published as a claude.ai Artifact.
- `js/` — `lexicon.js`, `generator.js`, `patterns.js` and `explainer.js` started as ports of the Swift files in
  `HanziStudy/Models/`. The web copies are now ahead (`lexicon.js` has words the Swift file lacks), so change these first.
  `today.js` is the Today tab and its daily plan; `words.js` the Words tab; `listening.js` the tone drill; `reading.js` short readings.
  `stores.js` holds progress (and the `Memory` review model), settings and stroke checking; `ui.js` and `app.js` the screens.
- `data/` — copies of `HanziStudy/Resources/*.json`.
- `sw.js`, `manifest.webmanifest`, `icon-*.png` — offline support and home-screen icon (icons from `tools/make_web_icons.py`).

## Checks

`tools/test_web_sentences.sh` runs the generator through JavaScriptCore with the same checks as `tools/test_sentences.sh`.

## Running locally

From `HanziStudy/`: `python3 -m http.server 8767 --directory web`, then open http://localhost:8767.

## Free self-hosting (installable, offline)

Any static host works. With GitHub Pages: create a free public repository, upload the contents of `web/`,
then Settings → Pages → Deploy from branch. The site is at `https://<user>.github.io/<repo>/`.
On iPhone open it in Safari → Share → Add to Home Screen. After changing app files, bump `VERSION` in `sw.js`.

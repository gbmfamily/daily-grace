# Daily Grace

The Grace Bible Mission daily devotional online, in English and Yorùbá: a page for every day, the Sunday School lessons, a Bible in One Year plan, search, private notes and offline reading. Static site, no server, no npm packages. Free to read.

- `data/<year>/`: one folder per edition (`days.json`, `lessons.json`, `book.json`, `review.json`). `"online": false` in `book.json` keeps an edition off the site. This text is owned by the console.
- `data/bible/`: King James Version (public domain) and Biblica® Open Yoruba Contemporary Bible™ (CC BY-SA 4.0).
- `data/hymns.json`: a reserve copy of Hymns of Grace. Each build takes the hymns the lessons call for from hymns.gbmfamily.org (`/api/all.json`) and writes only those to `/api/hymns/<n>.json`; the reserve is used when that site cannot be reached. Correct hymns in the Hymns of Grace console.
- `src/`: `node src/build.js` writes `_site/`; `--preview` writes a one-page copy to `_preview/`.
- `src/share-images.js`: draws the picture WhatsApp and others show for each day and lesson, with its English topic. Needs Chrome and Node 22+; drawn ones are kept in `.cache/share`, so only changed topics are redrawn. `NO_SHARE_IMAGES=1 node src/build.js` skips them.
- `admin/`: the console, served at `/admin/`.
- `docs/`: SETUP, CONSOLE, UPDATES, API.

Release: commit, `node tools/make-update.js --since v<last> --version <new> --title "…"`, tag `v<new>`.

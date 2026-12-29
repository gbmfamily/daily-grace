# Daily Grace

The Grace Bible Mission daily devotional online, in English and Yorùbá: a page for every day, the Sunday School lessons, a Bible in One Year plan, search, private notes and offline reading. Static site, no server, no npm packages. Free to read.

- `data/<year>/`: one folder per edition (`days.json`, `lessons.json`, `book.json`, `review.json`). `"online": false` in `book.json` keeps an edition off the site. This text is owned by the console.
- `data/bible/`: King James Version (public domain) and Biblica® Open Yoruba Contemporary Bible™ (CC BY-SA 4.0).
- `data/hymns.json`: a reserve copy of Hymns of Grace. Each build takes the hymns the lessons call for from hymns.gbmfamily.org (`/api/all.json`) and writes only those to `/api/hymns/<n>.json`; the reserve is used when that site cannot be reached. Correct hymns in the Hymns of Grace console.
- The church's address, email, phone, year founded, social media links and the main menu are **not** kept here. They are changed once, on the church site: contact and social in its console (gbmfamily.org/admin/ → Site settings), the menu in `_data/menu.json` of gbmfamily/gbm-website. `src/church.js` reads them from `https://gbmfamily.org/api/site.json` at every build. The menu is also checked by every page as it opens (end of `src/assets/js/site.js`), so a menu change shows at once, about 10 minutes after the church site publishes at most. For the rest, `.github/workflows/church-watch.yml` compares gbmfamily.org with what this site last published (`/api/church.json`) every hour and starts a build when they differ; GitHub may run timed jobs late or skip them, so **Actions → Build and deploy → Run workflow** brings a change at once. If gbmfamily.org cannot be reached, a build uses what this site last published, then the reserve copy `data/church.json`; refresh that one when things change for good. GitHub pauses timed runs after 60 days without a commit; the Actions tab turns them on again. `src/church.js` is the same file in the Hymns of Grace repository: change both.
- `src/`: `node src/build.js` writes `_site/`; `--preview` writes a one-page copy to `_preview/`.
- `src/share-images.js`: draws the picture WhatsApp and others show for each day and lesson, with its English topic. Needs Chrome and Node 22+; drawn ones are kept in `.cache/share`, so only changed topics are redrawn. `NO_SHARE_IMAGES=1 node src/build.js` skips them.
- `admin/`: the console, served at `/admin/`.
- `docs/`: SETUP, CONSOLE, UPDATES, API.

Release: commit, `node tools/make-update.js --since v<last> --version <new> --title "…"`, tag `v<new>`.

## Search engines

- Every day, lesson, the calendar, the lesson list, the theme page and the home page have a Yorùbá twin under `/yo/` (for example `/yo/2027/01/01/`). It holds the Yorùbá text only, and the two are tied together with `hreflang`. Choosing English or Both there turns it into the ordinary page in place (`leaveYo` in `src/assets/js/site.js`).
- The home page is built with the day's reading in it. A build runs at 00:07 Nigeria time every day (`schedule` in `.github/workflows/deploy.yml`). If a build is late or missed, the page notices the date and draws the right reading itself. GitHub pauses scheduled builds after 60 days without a commit; any push or the Actions tab turns them on again.
- `sitemap.xml` dates come from the git history (`src/lastmod.js`), so they move only when the words change.

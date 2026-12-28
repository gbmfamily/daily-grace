# Data for other sites

Public JSON, readable from any site.

| Address | What it holds |
|---|---|
| `/api/index.json` | `years`, every day and lesson (titles, passages, plan), Bible book names |
| `/api/days/YYYY-MM-DD.json` | One devotion in full, `en` and `yo`, with `url`. `only` is set when just one language is ready. `sunday_school` is that week's lesson: `date`, `en`, `yo` (topics), `url` |
| `/api/months/YYYY-MM.json` | A month of devotions |
| `/api/lessons/YYYY-MM-DD.json` | A Sunday School lesson |
| `/api/hymns/<n>.json` | A hymn that a lesson calls for. For any other hymn use hymns.gbmfamily.org |
| `/api/hymn-lessons.json` | `hymns`: for each hymn number, the Sunday School lessons that call for it (`date`, `en`, `yo`, `url`). Read by hymns.gbmfamily.org |

Dates are Nigerian time (Africa/Lagos). To show today's reading on gbmfamily.org, fetch `/api/days/<today>.json` (its home page does this). These paths and fields stay stable; new fields may be added.

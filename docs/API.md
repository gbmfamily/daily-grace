# Data for other sites

Public JSON, readable from any site.

| Address | What it holds |
|---|---|
| `/api/index.json` | `years`, every day and lesson (titles, passages, plan), Bible book names |
| `/api/days/YYYY-MM-DD.json` | One devotion in full, `en` and `yo`, with `url`. `only` is set when just one language is ready |
| `/api/months/YYYY-MM.json` | A month of devotions |
| `/api/lessons/YYYY-MM-DD.json` | A Sunday School lesson |
| `/api/hymns/<n>.json` | A hymn that a lesson calls for. For any other hymn use hymns.gbmfamily.org |

Dates are Nigerian time (Africa/Lagos). To show today's reading on gbmfamily.org, fetch `/api/days/<today>.json`. These paths and fields stay stable; new fields may be added.

# HondaComp evidence viewer

A static Arabic, right-to-left viewer for the repository’s call recordings, WhatsApp exports, and other evidence files. The root site has three pill-button views: **تسجيلات المكالمات** (Call Recordings), **محادثات واتساب** (WhatsApp Conversations), and **أدلة أخرى** (Other Evidence). The calls view opens the newest paired recording/transcript, provides timestamp seeking and per-call download options, and keeps one audio player alive while the user switches views. WhatsApp messages preserve the existing green/right-side bubble treatment and date-pill grouping; exported wall-clock times are displayed as Cairo-local. Other evidence is presented in a searchable, filterable file explorer with previews where the browser supports them.

## Build and inventory refresh

`Site Configuration/build-manifests.py` scans the repository’s `call recordings/`, `WhatsApp Chat/`, and recursive `Non_WA_Media/` folders. It pairs audio and transcript filenames by their embedded recording date and time, derives audio duration, and writes `call-recordings.json`, `whatsapp-files.json`, and `non-wa-files.json` inside `Site Configuration/`. The GitHub Actions workflow at `.github/workflows/deploy-pages.yml` runs this generator whenever those folders or site sources change, assembles the site with `Site Configuration/index.html` as the published root entrypoint, and deploys the evidence folders with it. The browser checks manifest versions periodically while open; new repository content appears after its Pages deployment completes.

To preview the published layout locally from the repository root, generate the inventories, copy the files named in the workflow’s “Assemble site at Pages root” step into a temporary directory with the three evidence folders, and serve that directory over HTTP. Opening `Site Configuration/index.html` directly is also possible for development; its asset paths resolve to the repository’s sibling evidence folders. Browsers restrict fetch requests from `file://` URLs.

For GitHub Pages, set **Settings → Pages → Build and deployment → Source** to **GitHub Actions**. The workflow runs on relevant pushes to `main` or can be started manually from Actions. The former child URLs `chat.html` and `documents.html` remain redirects to their corresponding views in the shared app. The [site implementation and deployment specification](<Site Configuration/Developer Implementation & Deployment Spec.md>) is in `Site Configuration/`.

## Data and interpretation

Original evidence files are not changed. The older `evidence-map.json` remains in the repository as curated source/context data, but the current three-view viewer’s inventories are generated from the three evidence directories. Automated transcripts can contain transcription and speaker-attribution errors; the viewer does not invent speaker labels. The WhatsApp export has no source timezone, so displayed clock values are retained as Cairo-local wall time rather than converted from an assumed timezone. Date dividers use the IANA `Africa/Cairo` timezone. The right-side WhatsApp participant is displayed as **+20 10 90667899**.

## Access and privacy

The existing launch prompt accepts password `13262` and remembers the unlock for the current browser session. This is only a client-side viewing barrier: its value is inspectable, and all checked-in source files remain accessible directly by URL. GitHub Pages does not provide authentication for this static site. Review public-release scope and redact personal identifiers, private messages, vehicle-document numbers, and third-party material before sharing. For genuinely restricted viewing, keep the repository private and host it behind server-side access controls.

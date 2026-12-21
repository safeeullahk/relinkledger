# RelinkLedger

[Open the free web app](https://safeeullahk.github.io/relinkledger/) · A local-first audit for moving editing projects between disks, computers and collaborators.

## Why this exists

Camera cards and field recorders often reset filenames. Relinking by basename after a move can accidentally attach clips from the wrong card. In [this Premiere discussion](https://community.adobe.com/questions-729/premiere-keeps-linking-to-the-wrong-source-clips-1401320) an editor reported incorrect clips after reorganizing media. In [this March 7, 2026 Resolve discussion](https://www.reddit.com/r/davinciresolve/comments/1rn9mjg/relinking_audio_with_all_indentical_file_names/), an editor inheriting 70 interviews reported repeated audio filenames being attached to the wrong interview. Premiere's [Link Media](https://helpx.adobe.com/ca/premiere/desktop/organize-media/ingest-proxy-workflow/relink-offline-clips.html) uses selected file properties; RelinkLedger is an independent, read-only checklist that records source content evidence at handoff and compares it on the receiving machine. No editing plugin or account required.

## Use it

1. In Premiere Pro export [Final Cut Pro XML](https://helpx.adobe.com/premiere/desktop/render-and-export/export-files/export-a-project-as-a-final-cut-pro-xml-file.html) (xmeml). In Final Cut Pro export FCPXML; for an fcpxmld bundle, select its XML file. Export while all media is linked. No changes are made to that XML.
2. Choose your XML and the local media folder, including camera-card subfolders. Run the audit. All parsed **unique original file URLs** are checked, including resources that might not appear in the final cut. Any skipped references are explicitly reported.
3. Review the list of candidates per source, using the visible original paths and matching suffix lengths. Multiple same-name files remain ambiguous, even if one path is suggested. Choose or clear a proposed candidate manually.
4. If auditing the **original** media folder, review all selected files and capture the source ledger. Confirm that source selections are correct first. Share the JSON with a trusted collaborator along with the project and media; it contains original absolute paths and fingerprints, not media bytes.
5. At the destination, open that JSON instead of an XML and select the relocated media folder. The tool compares size and SHA-256 content fingerprints; by default it also tests same-size files to identify renamed media. Inspect ambiguity, mismatch and missing results. Export a CSV report to use while manually relinking.

The built-in sample is synthetic. It simulates swapped camera clips, renamed media, altered and missing files, duplicate copies and an unverified title asset.

## Evidence and limits

- Full-content match means that one candidate has a matching size and digest of the complete file (files at most 3 MiB). A sampled match means one same-size candidate has a matching digest over three 1 MiB blocks: start, centered, and end. Changes outside those blocks can be missed. The digest is SHA-256 over a versioned header plus bytes; it is not the conventional raw-file SHA-256. These are evidence for review, not a substitute for footage/timecode confirmation. A fingerprint is only as trustworthy as the source selection.
- Without a source fingerprint, one matching filename is **unverified**. Multiple basename collisions, multiple fingerprint matches, and multiple automatic mappings to the same destination are ambiguous. The tool does not silently resolve ties. Manual selections do not change evidence verdicts. A CSV report warns about shared destinations. Source capture rejects repeated selected destinations.
- The audit reads `file` / `pathurl` in xmeml and `asset` original-media representations (or legacy `asset src`) in FCPXML. Proxy URLs are excluded; other formats, relative URL references and custom/external XML entities are unsupported. The tool does not load proprietary .prproj, .drp or .fcpbundle files, inspect codecs, tape names, timecodes, container metadata, or detect transcoded proxies. It does not rewrite or relink projects. File names are compared case-insensitively and NFC-normalized; path suffix is suggestive only.
- Maximum project/ledger input is 20 MiB, 5,000 unique original paths and 10,000 selected folder files. More than 200 candidates for a reference produces a review result instead of guessing. For large media, the bounded sample reads only 3 MiB, but many candidate files and slower disks can still take time. Narrow the folder or turn off renamed-media search if necessary. Web Crypto requires a secure context, generally HTTPS or a modern local file browser.
- Files remain in the browser. No backend, analytics, API keys, file upload or storage of media. The app has a restrictive content security policy. The session lives in memory. JSON and CSV exports include paths, so do not share them publicly. CSV formula-like fields are prefixed with an apostrophe for spreadsheet safety.

## Offline operation and tests

Download this repository as a ZIP, extract it, and open `docs/index.html` in a modern browser (desktop Chrome or Edge recommended for selecting folders). Keep the other files in `docs/` beside it. There are no runtime dependencies.

Core regression tests (Node.js 24):

```sh
node --test tests/core.test.cjs
```

Browser integration tests (Node.js 24 and Playwright, optional development dependencies):

```sh
npm install --no-save --no-package-lock playwright@1.57.0
npx playwright install chromium
node tests/browser.cjs
```

Set `CHROME_PATH` to use a local Chrome/Chromium executable, or set `RELINKLEDGER_URL` to test a deployed site. The browser suite covers the sample, filter/search, CSV download, xmeml and FCPXML import, folder reads, JSON ledger capture and reload, swapped and renamed clips, unsafe XML rejection and mobile overflow. Source files are original HTML, CSS and JavaScript. The public repository includes one bounded CI job on GitHub's standard free public runner.

## Hosting

Static `/docs` folder on GitHub Pages, with no paid services or custom domain. GitHub Free supports Pages from public repositories. [Pages limits](https://docs.github.com/en/pages/getting-started-with-github-pages/github-pages-limits) include 1 GB per published site and a soft monthly bandwidth limit of 100 GB. [Standard GitHub-hosted runners for public repositories](https://docs.github.com/en/actions/concepts/billing-and-usage) are free. The app remains free and noncommercial. If Pages is unavailable, the offline ZIP route requires no hosting.

RelinkLedger is independent of Adobe, Apple and Blackmagic Design.

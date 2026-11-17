# Design index

Source: Claude artifact be5ef0d8-4c97-4c47-bd86-827590bbe611 ("Dwell in the Light — Web App Screens"). Files are verbatim copies. Board titles come from `canvas.json`.

## Page: event

| File | Title |
|---|---|
| Main.dc.html | Home — desktop 16:9 (sideways) |
| HomeMobile.dc.html | Home — mobile |
| RegisterDesktop.dc.html | Register — desktop, one question at a time |
| RegisterMobile.dc.html | Register — mobile, keyboard-safe |
| PassDesktop.dc.html | Your pass — desktop |
| PassMobile.dc.html | Your pass — mobile |
| Admin.dc.html | Admin — registrations |
| Scanner.dc.html | Door scanner — mobile |

## Page: shop

| File | Title |
|---|---|
| Hub.dc.html | shop home — featured drop, live now, archive · desktop |
| HubMobile.dc.html | shop home — featured drop, live now, archive · mobile |
| HoodieDesk.dc.html | hoodie — scroll zooms into details · desktop |
| HoodieDrop.dc.html | hoodie — scroll zooms into details · mobile |
| TeeDesk.dc.html | tee — lineup blurs, one model steps forward · desktop |
| TeeDrop.dc.html | tee — lineup blurs, one model steps forward · mobile |
| LimitedDesk.dc.html | limited — countdown turns into stock left · desktop |
| LimitedDrop.dc.html | limited — countdown turns into stock left · mobile |
| ArchiveDesk.dc.html | archive — sold-out drops · desktop |
| Archive.dc.html | archive — sold-out drops · mobile |
| MerchTable.dc.html | merch table — on-site sell + collect (studio) |

## Other files

- `canvas.json`: board layout, pages and titles.
- `tokens.json`: Dwell in the Light design system tokens (from `project/ds/dwell-in-the-light/tokens.json`).

## Images

Board files reference images as `/_blob/<id>` URLs. Where fetched, they map to `design/assets/<id>.*`.

None were fetched: `list_assets` listed 7 assets but all are marked unreadable, so `read_asset` is refused. Referenced ids (not in the repo):

- 933beb798ff395ef221c789be5098a15 (jpeg)
- 8f204a311705504ebbe96e303a2deae2 (jpeg)
- b77185482ac9b419506f8b8a7baf74f7 (jpeg)
- b14542d381b730e06b93e6b1ea9e7ac4 (jpeg)
- 11c1394dde5ebfa0075b6245abbbc379 (jpeg)
- 6feef71871f2ccc0db8429d8b6362546 (jpeg)
- 811fc1c963b48b9e7ede595373d24eef (png, the DITL logo)

The boards also reference `./support.js` and `./fonts/*`, which were not in the requested file list and were not copied.

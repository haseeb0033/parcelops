# ParcelOps

## Live demo

[Open the live demo](https://haseeb0033.github.io/parcelops/)

Actual browser-local demo. Synthetic fixture risk filtering verified (5 of 9 rows); not a live carrier connection.

**A calmer control center for delivery operations.** ParcelOps helps small ecommerce teams spot shipments that could miss their promise, triage carrier exceptions, and keep their shipment list in one place.

![Illustrative ParcelOps shipment dashboard with summary cards and risk-ranked queue](docs/dashboard-preview.svg)

*Design mockup, not a live carrier dashboard or measured operational result. Use the bundled synthetic demo below to see the running interface; card counts depend on the current local data and dates.*

## What it does

- **Prioritizes delivery risk.** A transparent rules-based score surfaces carrier exceptions, overdue estimates, late ETAs, and promises due within 24 hours.
- **Gives teams a practical work queue.** Search by recipient, tracking number, carrier, route, or status; filter by carrier, risk, and delivery state; sort by urgency.
- **Keeps shipment records usable.** Add and edit statuses, inspect route and latest-event details, and remove old records.
- **Fits existing workflows.** Import carrier or order CSV exports, update records by tracking number, and export the current workspace back to CSV.
- **Works without an account or a backend.** The app runs in a browser and saves its workspace to that device. Demo data makes the first visit useful immediately.

## Try it

Requires Git (or download the repository ZIP), a modern browser, Python 3 for the local static server, and Node.js 20+ only if you want to run tests. The app itself has no runtime or build dependencies; no `npm install`, API key, or backend is required.

```sh
git clone https://github.com/haseeb0033/parcelops.git
cd parcelops
npm test
python3 -m http.server 4173
```

Open [http://localhost:4173](http://localhost:4173). The app is static; any static file host can serve it. On Windows, use `py -3 -m http.server 4173`; stop the server with Ctrl+C. Run from the repository root so the ES modules and styles load correctly.

## Expected demo results

On a fresh browser profile, the built-in synthetic dataset contains **9 shipments**. For a fixed demo date of 2026-12-28 (UTC), the current `makeDemoShipments` and `scoreShipment` rules produce 7 active shipments, 5 needing attention (3 critical + 2 at risk), 4 due that day and a 100% on-time rate from the **single** delivered example. This is a deterministic fixture check, not carrier telemetry or a performance claim; local date/time or edited data can change the dashboard.

| Try this | Expected result |
| --- | --- |
| Open Overview on a fresh profile | Summary cards and a nine-row synthetic shipment queue with risk labels. |
| Open Exceptions / Needs attention | The queue contains only Critical or At risk records. |
| Search for a tracking ID | Only matching shipments appear; Clear filters restores the current queue. |
| Import the one-row CSV example below | `DEMO-001` is added with Critical priority; re-import updates that tracking ID instead of duplicating it. |
| Export shipments | A CSV with tracking and all supported fields downloads; it can be imported again. |

Save this synthetic sample as `demo.csv` and import it using **Import CSV**. The explicit exception status remains Critical independently of the dates.

```csv
Tracking,Status,ETA,Promised
DEMO-001,Exception,2027-01-02,2027-01-02
```

A fresh isolated JavaScript execution of the published domain module parsed this row with the expected placeholders and round-tripped the nine demo records through CSV. This checks the domain functions rather than the whole browser interface.

## Importing shipment data

Choose **Import CSV** and upload a file smaller than 2 MB. A `Tracking` or `Tracking Number` column is required. Other recognized columns are optional:

| Field | Accepted column names |
| --- | --- |
| `tracking` | Tracking, Tracking Number, Tracking ID |
| `customer` | Customer, Recipient, Name |
| `carrier` | Carrier, Shipping Carrier |
| `origin` | Origin, Ship From, From |
| `destination` | Destination, Ship To, To |
| `status` | Status, Shipment Status |
| `eta` | ETA, Estimated Delivery, Estimated Arrival |
| `promisedAt` | Promised, Promised Delivery, Delivery Date |
| `deliveredAt` | Delivered At, Actual Delivery Date |
| `shippedAt` | Shipped At, Ship Date |
| `lastEvent` | Last Event, Event, Last Update |

Dates should use `YYYY-MM-DD`. Missing optional fields receive visible placeholders; an omitted ETA or promise copies the other if available, and missing or invalid dates are marked Check dates. A missing tracking number or malformed CSV rejects the import. Re-importing a tracking number updates that shipment instead of creating a duplicate. Export includes all supported fields.

## Risk rules

| Condition | Priority |
| --- | --- |
| Carrier exception, hold, or lost status | Critical |
| ETA has passed, or is more than two days after the promise | Critical |
| ETA is after the promise | At risk |
| Promise falls today or tomorrow | Watch |
| ETA meets the promise and is more than a day away | On track |
| Delivered status | Delivered |

These are operational signals, not carrier guarantees. They use the dates and statuses in the workspace; updates are manual or supplied by CSV. The on-time rate uses actual delivery dates when available.

## Privacy and limitations

Shipment data stays in browser `localStorage`; ParcelOps has no server, user accounts, analytics, or carrier API connections. Anyone with access to the browser profile can access its saved workspace. Use synthetic data for demos and avoid storing sensitive customer information on shared devices. Clearing browser storage removes the saved workspace. **Restore demo data** replaces the current local workspace after confirmation.

Automatic carrier tracking, multi-user access, authentication, and cloud backup are intentionally outside this lightweight starter. Carrier CSV formats vary, so check the recognized columns above before importing.

## Development

```sh
npm test
```

The test suite uses Node's built-in test runner and covers risk scoring and CSV import/export without installing dependencies.

## License

MIT. See [LICENSE](LICENSE).

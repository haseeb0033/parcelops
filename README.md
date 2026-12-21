# ParcelOps

**A calmer control center for delivery operations.** ParcelOps helps small ecommerce teams spot shipments that could miss their promise, triage carrier exceptions, and keep their shipment list in one place.

![ParcelOps shipment dashboard](docs/dashboard-preview.svg)

## What it does

- **Prioritizes delivery risk.** A transparent rules-based score surfaces carrier exceptions, overdue estimates, late ETAs, and promises due within 24 hours.
- **Gives teams a practical work queue.** Search by recipient, tracking number, carrier, route, or status; filter by carrier, risk, and delivery state; sort by urgency.
- **Keeps shipment records usable.** Add and edit statuses, inspect route and latest-event details, and remove old records.
- **Fits existing workflows.** Import carrier or order CSV exports, update records by tracking number, and export the current workspace back to CSV.
- **Works without an account or a backend.** The app runs in a browser and saves its workspace to that device. Demo data makes the first visit useful immediately.

## Try it

Requires Node.js 20+ for tests. The app itself has no runtime or build dependencies.

```sh
git clone https://github.com/haseeb0033/parcelops.git
cd parcelops
npm test
python3 -m http.server 4173
```

Open [http://localhost:4173](http://localhost:4173). The app is static; any static file host can serve it.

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

Dates should use `YYYY-MM-DD`. Missing optional fields receive safe, visible placeholders; a missing tracking number or malformed CSV rejects the import. Re-importing a tracking number updates that shipment instead of creating a duplicate. Export includes all supported fields.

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

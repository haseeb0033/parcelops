export const STORAGE_KEY = "parcelops.shipments.v1";

const DAY = 24 * 60 * 60 * 1000;
const RISK_ORDER = { critical: 0, "at-risk": 1, watch: 2, "on-track": 3, delivered: 4 };
const STATUS_BY_KEY = {
  intransit: "In transit",
  outfordelivery: "Out for delivery",
  exception: "Exception",
  deliveryexception: "Exception",
  delivered: "Delivered",
  customs: "Customs",
  labelcreated: "Label created",
};

function normalizeStatus(value) {
  const status = String(value ?? "").trim();
  return (STATUS_BY_KEY[status.toLowerCase().replace(/[^a-z]/g, "")] ?? status) || "In transit";
}

export function scoreShipment(shipment, now = Date.now()) {
  const status = String(shipment.status ?? "").toLowerCase();
  if (status === "delivered") return { key: "delivered", label: "Delivered", detail: "Shipment delivered" };
  if (["exception", "on hold", "lost"].some((value) => status.includes(value))) {
    return { key: "critical", label: "Critical", detail: "Carrier exception needs attention" };
  }

  const eta = Date.parse(shipment.eta);
  const promised = Date.parse(shipment.promisedAt);
  if (!Number.isFinite(eta) || !Number.isFinite(promised)) {
    return { key: "watch", label: "Check dates", detail: "Add a valid estimated and promised date" };
  }
  const today = Math.floor(now / DAY) * DAY;
  if (eta < today) return { key: "critical", label: "Critical", detail: "Estimated delivery date has passed" };
  if (eta - promised > 2 * DAY) return { key: "critical", label: "Critical", detail: "Estimated delivery is more than 2 days late" };
  if (eta > promised) return { key: "at-risk", label: "At risk", detail: "Estimated delivery is after the promise" };
  if (promised - today <= DAY) return { key: "watch", label: "Watch", detail: "Promised delivery is within 24 hours" };
  return { key: "on-track", label: "On track", detail: "Estimated to arrive on time" };
}

export function riskRank(shipment, now = Date.now()) {
  return RISK_ORDER[scoreShipment(shipment, now).key] ?? 2;
}

export function parseCsv(text) {
  const rows = [];
  let row = [];
  let cell = "";
  let quoted = false;
  let afterQuote = false;
  const input = String(text).replace(/^\uFEFF/, "");

  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"' && input[i + 1] === '"') {
        cell += '"';
        i += 1;
      } else if (char === '"') {
        quoted = false;
        afterQuote = true;
      } else {
        cell += char;
      }
    } else if (char === '"') {
      if (cell.length) throw new Error(`Unexpected quote at character ${i + 1}.`);
      quoted = true;
    } else if (char === ",") {
      row.push(cell);
      cell = "";
      afterQuote = false;
    } else if (char === "\n" || char === "\r") {
      if (char === "\r" && input[i + 1] === "\n") i += 1;
      row.push(cell);
      if (row.some((value) => value.trim())) rows.push(row);
      row = [];
      cell = "";
      afterQuote = false;
    } else {
      if (afterQuote) {
        if (/\s/.test(char)) continue;
        throw new Error(`Unexpected character after a quoted field at character ${i + 1}.`);
      }
      cell += char;
    }
  }
  if (quoted) throw new Error("CSV contains an unclosed quoted field.");
  row.push(cell);
  if (row.some((value) => value.trim())) rows.push(row);
  if (!rows.length) return [];

  const headers = rows.shift().map((header) => header.trim().toLowerCase().replace(/[\s_-]+/g, ""));
  const aliases = {
    tracking: ["tracking", "trackingnumber", "trackingid", "trackingno"],
    customer: ["customer", "recipient", "name"],
    carrier: ["carrier", "shippingcarrier"],
    origin: ["origin", "shipfrom", "from"],
    destination: ["destination", "shipto", "to"],
    status: ["status", "shipmentstatus"],
    eta: ["eta", "estimateddelivery", "estimatedarrival"],
    promisedAt: ["promisedat", "promised", "promiseddelivery", "deliverydate"],
    deliveredAt: ["deliveredat", "actualdelivery", "actualdeliverydate"],
    shippedAt: ["shippedat", "shipdate"],
    lastEvent: ["lastevent", "event", "lastupdate"],
  };
  const indexes = Object.fromEntries(
    Object.entries(aliases).map(([field, names]) => [field, headers.findIndex((header) => names.includes(header))]),
  );
  if (indexes.tracking < 0) throw new Error("CSV must include a Tracking or Tracking Number column.");

  return rows.map((values, index) => {
    const get = (field) => indexes[field] < 0 ? "" : (values[indexes[field]] ?? "").trim();
    const tracking = get("tracking");
    if (!tracking) throw new Error(`Row ${index + 2} is missing a tracking number.`);
    const eta = get("eta") || get("promisedAt");
    const promisedAt = get("promisedAt") || eta;
    return {
      id: createId(),
      tracking,
      customer: get("customer") || "Customer",
      carrier: get("carrier") || "Other",
      origin: get("origin") || "Not provided",
      destination: get("destination") || "Not provided",
      status: normalizeStatus(get("status")),
      eta,
      promisedAt,
      deliveredAt: get("deliveredAt"),
      shippedAt: get("shippedAt"),
      lastEvent: get("lastEvent") || "Shipment imported",
    };
  });
}

export function toCsv(shipments) {
  const headers = ["tracking", "customer", "carrier", "origin", "destination", "status", "eta", "promisedAt", "deliveredAt", "shippedAt", "lastEvent"];
  const quote = (value) => {
    const text = String(value ?? "");
    return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
  };
  return [headers.join(","), ...shipments.map((shipment) => headers.map((header) => quote(shipment[header])).join(","))].join("\r\n");
}

export function createId() {
  return globalThis.crypto?.randomUUID?.() ?? `shipment-${Date.now()}-${Math.random().toString(36).slice(2, 9)}`;
}

export function makeDemoShipments(now = new Date()) {
  const date = (offset) => {
    const value = new Date(now);
    value.setDate(value.getDate() + offset);
    return `${value.getFullYear()}-${String(value.getMonth() + 1).padStart(2, "0")}-${String(value.getDate()).padStart(2, "0")}`;
  };
  const items = [
    ["1Z84X20A0391814201", "Olivia Chen", "UPS", "Brooklyn, NY", "Austin, TX", "In transit", 1, 0, "Departed regional hub · Louisville, KY"],
    ["9400111899223456712048", "Marcus Lee", "USPS", "Denver, CO", "Seattle, WA", "Out for delivery", 0, 0, "Arrived at local post office · Seattle, WA"],
    ["61299904085720344182", "Ava Rodriguez", "FedEx", "Los Angeles, CA", "Portland, OR", "Exception", 2, 0, "Address clarification required"],
    ["1Z84X20A0391814202", "Noah Williams", "UPS", "Chicago, IL", "Boston, MA", "In transit", 3, 0, "In transit · Harrisburg, PA"],
    ["9274890277000881145720", "Sophia Patel", "USPS", "Miami, FL", "Atlanta, GA", "In transit", 1, 1, "Departed facility · Jacksonville, FL"],
    ["781644992011", "Ethan Kim", "DHL", "San Jose, CA", "New York, NY", "Customs", 4, 1, "Customs clearance in progress"],
    ["1Z84X20A0391814203", "Isabella Brooks", "UPS", "Phoenix, AZ", "San Diego, CA", "Delivered", -1, -1, "Delivered · Front door"],
    ["61299904085720344183", "Liam Thompson", "FedEx", "Nashville, TN", "Charlotte, NC", "In transit", 2, 2, "Package moving through network"],
    ["9400111899223456712049", "Mia Johnson", "USPS", "Dallas, TX", "Houston, TX", "Label created", 5, 3, "Pre-shipment · Label created"],
  ];
  return items.map(([tracking, customer, carrier, origin, destination, status, etaOffset, promiseOffset, lastEvent], index) => ({
    id: `demo-${index + 1}`,
    tracking,
    customer,
    carrier,
    origin,
    destination,
    status,
    eta: date(etaOffset),
    promisedAt: date(promiseOffset),
    deliveredAt: status === "Delivered" ? date(-1) : "",
    shippedAt: date(-2 - index),
    lastEvent,
  }));
}

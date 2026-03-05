const API_BASE = "https://api.supabase.com";

let authToken = null;
let selectedFormat = "csv";
let organizations = [];

const statusEl = document.getElementById("status");
const orgSelect = document.getElementById("org-select");
const dateStart = document.getElementById("date-start");
const dateEnd = document.getElementById("date-end");
const downloadBtn = document.getElementById("download-btn");
const formatBtns = document.querySelectorAll(".format-btn");

// --- Status helpers ---

function showStatus(msg, type) {
  statusEl.className = "status " + type;
  statusEl.textContent = msg;
}

function clearStatus() {
  statusEl.className = "status";
  statusEl.textContent = "";
}

// --- Format selection ---

formatBtns.forEach((btn) => {
  btn.addEventListener("click", () => {
    formatBtns.forEach((b) => b.classList.remove("active"));
    btn.classList.add("active");
    selectedFormat = btn.dataset.format;
  });
});

// --- Date defaults (last 7 days) ---

function initDates() {
  const now = new Date();
  const weekAgo = new Date(now);
  weekAgo.setDate(weekAgo.getDate() - 7);
  dateEnd.value = now.toISOString().split("T")[0];
  dateStart.value = weekAgo.toISOString().split("T")[0];
}

// --- Get auth token from the Supabase dashboard tab ---

async function getAuthToken() {
  const [tab] = await chrome.tabs.query({
    active: true,
    currentWindow: true,
  });

  if (!tab || !tab.url || !tab.url.includes("supabase.com")) {
    throw new Error(
      "Please navigate to the Supabase dashboard (supabase.com) first"
    );
  }

  return new Promise((resolve, reject) => {
    chrome.tabs.sendMessage(tab.id, { type: "GET_AUTH_TOKEN" }, (response) => {
      if (chrome.runtime.lastError) {
        reject(
          new Error(
            "Cannot connect to Supabase dashboard. Try refreshing the page."
          )
        );
        return;
      }
      if (response.error) {
        reject(new Error(response.error));
        return;
      }
      resolve(response.token);
    });
  });
}

// --- Fetch organizations ---

async function fetchOrganizations(token) {
  const res = await fetch(`${API_BASE}/platform/organizations`, {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) throw new Error(`Failed to fetch organizations (${res.status})`);
  return res.json();
}

// --- Fetch audit logs (paginate by day to handle large ranges) ---

async function fetchAuditLogs(token, orgId, startDate, endDate) {
  const start = new Date(startDate);
  start.setUTCHours(0, 0, 0, 0);
  const end = new Date(endDate);
  end.setUTCHours(23, 59, 59, 999);

  const url = new URL(`${API_BASE}/platform/organizations/${orgId}/audit`);
  url.searchParams.set("iso_timestamp_start", start.toISOString());
  url.searchParams.set("iso_timestamp_end", end.toISOString());

  const res = await fetch(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: "application/json" },
  });
  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      detail = body.message || body.error || JSON.stringify(body);
    } catch {}
    if (res.status === 401) {
      throw new Error("Session expired. Refresh the Supabase dashboard and try again.");
    }
    if (res.status === 403 || (res.status === 400 && detail.includes("upgrade"))) {
      throw new Error("Audit logs require a Team or Enterprise plan for this organization.");
    }
    throw new Error(`API error (${res.status}): ${detail}`);
  }

  const data = await res.json();
  return data.result || [];
}

// --- Convert to output formats ---

function toCSV(logs) {
  const headers = [
    "occurred_at",
    "actor_email",
    "actor_ip",
    "actor_token_type",
    "action_name",
    "action_method",
    "action_route",
    "action_status",
    "target_description",
    "target_project_ref",
    "target_org_slug",
  ];

  const escapeCSV = (val) => {
    if (val == null) return "";
    const str = String(val);
    if (str.includes(",") || str.includes('"') || str.includes("\n")) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  };

  const rows = logs.map((log) => {
    const rawActionMeta = log.action?.metadata;
    const meta = Array.isArray(rawActionMeta) ? rawActionMeta[0] || {} : rawActionMeta || {};
    const rawActorMeta = log.actor?.metadata;
    const actorMeta = Array.isArray(rawActorMeta) ? rawActorMeta[0] || {} : rawActorMeta || {};
    const targetMeta = log.target?.metadata || {};
    return [
      log.occurred_at,
      actorMeta.email,
      actorMeta.ip,
      actorMeta.tokenType,
      log.action?.name,
      meta.method,
      meta.route,
      meta.status,
      log.target?.description,
      targetMeta.project_ref || targetMeta.ref,
      targetMeta.org_slug,
    ]
      .map(escapeCSV)
      .join(",");
  });

  return headers.join(",") + "\n" + rows.join("\n");
}

function toJSONL(logs) {
  return logs.map((log) => JSON.stringify(log)).join("\n");
}

function toJSON(logs) {
  return JSON.stringify(logs, null, 2);
}

// --- Trigger download ---

function downloadFile(content, filename, mimeType) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

// --- Main download handler ---

downloadBtn.addEventListener("click", async () => {
  clearStatus();
  const orgId = orgSelect.value;
  if (!orgId) {
    showStatus("Please select an organization", "error");
    return;
  }
  if (!dateStart.value || !dateEnd.value) {
    showStatus("Please select a date range", "error");
    return;
  }

  downloadBtn.disabled = true;
  downloadBtn.textContent = "Fetching...";

  try {
    // Re-fetch token in case it was refreshed
    let token;
    try {
      token = await getAuthToken();
    } catch {
      token = authToken; // fall back to the one we got initially
    }

    showStatus("Fetching audit logs...", "info");
    const logs = await fetchAuditLogs(
      token,
      orgId,
      dateStart.value,
      dateEnd.value
    );

    if (logs.length === 0) {
      showStatus("No audit logs found for the selected period", "info");
      return;
    }

    const orgName =
      orgSelect.options[orgSelect.selectedIndex]?.text || orgId;
    const dateSuffix = `${dateStart.value}_${dateEnd.value}`;
    let content, filename, mime;

    switch (selectedFormat) {
      case "csv":
        content = toCSV(logs);
        filename = `audit-logs_${orgName}_${dateSuffix}.csv`;
        mime = "text/csv";
        break;
      case "jsonl":
        content = toJSONL(logs);
        filename = `audit-logs_${orgName}_${dateSuffix}.jsonl`;
        mime = "application/x-ndjson";
        break;
      case "json":
        content = toJSON(logs);
        filename = `audit-logs_${orgName}_${dateSuffix}.json`;
        mime = "application/json";
        break;
    }

    downloadFile(content, filename, mime);
    showStatus(`Downloaded ${logs.length} log entries`, "success");
  } catch (e) {
    showStatus(e.message, "error");
  } finally {
    downloadBtn.disabled = false;
    downloadBtn.textContent = "Download Audit Logs";
  }
});

// --- Init ---

async function init() {
  initDates();

  try {
    authToken = await getAuthToken();
  } catch (e) {
    showStatus(e.message, "error");
    return;
  }

  try {
    organizations = await fetchOrganizations(authToken);
    orgSelect.innerHTML = "";
    organizations.forEach((org) => {
      const option = document.createElement("option");
      option.value = org.slug;
      option.textContent = org.name;
      orgSelect.appendChild(option);
    });
    orgSelect.disabled = false;
    downloadBtn.disabled = false;
  } catch (e) {
    showStatus("Failed to load organizations: " + e.message, "error");
  }
}

init();

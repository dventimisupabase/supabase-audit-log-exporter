# Supabase Audit Log Exporter

A Chrome extension that exports [Supabase Platform Audit Logs](https://supabase.com/docs/guides/security/platform-audit-logs) as CSV, JSONL, or JSON.

The Supabase dashboard currently has no built-in export for audit logs. This extension fills that gap by calling the platform API directly using your existing browser session.

## Requirements

- Google Chrome
- A Supabase account signed into the [dashboard](https://supabase.com/dashboard)
- An organization on the **Team** or **Enterprise** plan (audit logs are not available on Free/Pro)

## Install

1. Clone this repo or download the source
2. Open `chrome://extensions/` in Chrome
3. Enable **Developer mode** (top-right toggle)
4. Click **Load unpacked** and select the extension folder

## Usage

1. Navigate to the Supabase dashboard and make sure you're signed in
2. Click the extension icon in the Chrome toolbar
3. Select your organization and date range
4. Choose a format: **CSV**, **JSONL**, or **JSON**
5. Click **Download Audit Logs**

## Output Formats

### CSV

Flat columns: `occurred_at`, `actor_email`, `actor_ip`, `actor_token_type`, `action_name`, `action_method`, `action_route`, `action_status`, `target_description`, `target_project_ref`, `target_org_slug`.

### JSONL

One JSON object per line — the raw audit log entries from the API. Ideal for log ingestion pipelines.

### JSON

A single JSON array of all audit log entries, pretty-printed.

## How It Works

The extension reads the session JWT from `localStorage` on the Supabase dashboard and uses it to call:

```
GET https://api.supabase.com/platform/organizations/{slug}/audit
    ?iso_timestamp_start=<ISO8601>
    &iso_timestamp_end=<ISO8601>
```

No backend, no additional authentication, no stored credentials. The token refreshes automatically as long as the dashboard tab is open.

## Limitations

- Requires an active Supabase dashboard session (JWT expires every ~30 minutes, auto-refreshed by the dashboard)
- Only available for Team and Enterprise plan organizations
- Date range is the only supported filter (no server-side filtering by actor or action)

## License

MIT

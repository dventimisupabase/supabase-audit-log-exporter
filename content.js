// Content script: reads the Supabase dashboard auth token from localStorage
// and responds to messages from the popup.

chrome.runtime.onMessage.addListener((request, sender, sendResponse) => {
  if (request.type === "GET_AUTH_TOKEN") {
    try {
      const raw = localStorage.getItem("supabase.dashboard.auth.token");
      if (!raw) {
        sendResponse({ error: "Not signed in to Supabase dashboard" });
        return;
      }
      const parsed = JSON.parse(raw);
      const accessToken = parsed.access_token || parsed?.currentSession?.access_token;
      if (!accessToken) {
        sendResponse({ error: "No access token found in session" });
        return;
      }
      sendResponse({ token: accessToken });
    } catch (e) {
      sendResponse({ error: "Failed to read auth token: " + e.message });
    }
  }
  return true; // keep channel open for async response
});

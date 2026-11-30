// AI Access (design handoff ai_access.zip): a per-project, token-gated
// local MCP server, letting an AI assistant (e.g. Claude Desktop) read
// and -- within an explicitly granted scope -- act on one wigwag project
// at a time. Tauri-only: it needs a real local server process, which a
// plain webview (plain browser wigwag.html, or the Matrix widget bridge
// bridges/wigwag-matrix-host.html) can never provide. Confirmed by
// reading src/wigwag-app.js's own activateRoomMode (ROOM_MODE_CAPABILITIES
// is only ever set via a postMessage handshake with a parent frame, which
// the Tauri app's own top-level window never receives) that the Tauri
// app only ever runs Local Mode (IndexedDB-backed) projects -- so this
// module deliberately never touches Matrix/room-mode concerns at all.
//
// Architecture: this module is a thin PROTOCOL PROXY, not a second
// implementation of wigwag's data model. It speaks MCP (via rmcp) and
// enforces the token/scope/expiry gate, then forwards every tool call
// into a webview via a Tauri event + a correlated reply, exactly the way
// "ask the frontend something and await its answer" is already done
// elsewhere in Tauri apps -- the actual read/write logic (deriving field
// values, signing a new history entry, persisting the doc) lives entirely
// in src/wigwag-app.js, reusing wigwag-core.js's existing pure functions.
// This avoids exactly the dual-maintenance trap this project already got
// burned by once (wigwag-core.js vs. wigwag.html's own embedded copy --
// see .github/workflows/deploy-pages.yml's own comment).

use std::collections::HashMap;
use std::sync::Mutex;
use std::time::{Duration, SystemTime, UNIX_EPOCH};

use rand::RngCore;
use serde::{Deserialize, Serialize};
use tauri::{AppHandle, Emitter, Manager};
use tokio::sync::oneshot;

use rmcp::handler::server::common::Extension as McpExtension;
use rmcp::handler::server::wrapper::Parameters;
use rmcp::model::{CallToolResult, ContentBlock};
use rmcp::transport::streamable_http_server::{
    session::local::LocalSessionManager, StreamableHttpServerConfig, StreamableHttpService,
};
use rmcp::{tool, tool_router};

const PORT: u16 = 8934;
// Renew always extends to exactly this far from "now" -- not a sliding
// window off the old expiry -- simplest semantics a user can reason
// about at a glance (matches the handoff's own "Renew 4h" button label).
const RENEW_MS: u64 = 4 * 60 * 60 * 1000;
// How long a tool call waits for the webview's reply before giving up --
// generous enough for a human-attended app to wake/repaint a window, but
// still a bounded, real error instead of an MCP client hanging forever.
const CALL_TIMEOUT: Duration = Duration::from_secs(10);

fn now_ms() -> u64 {
    SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_millis() as u64)
        .unwrap_or(0)
}

fn gen_token() -> String {
    let mut bytes = [0u8; 32];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

#[derive(Clone, Serialize, Deserialize)]
pub struct AiScopes {
    pub comment: bool,
    pub edit: bool,
    pub status: bool,
}

#[derive(Clone)]
struct ProjectAccess {
    token: String,
    scopes: AiScopes,
    expires_at_ms: u64,
}

impl ProjectAccess {
    fn is_live(&self) -> bool {
        now_ms() < self.expires_at_ms
    }
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct EnableResponse {
    port: u16,
    token: String,
    expires_at_ms: u64,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct AiAccessStateView {
    enabled: bool,
    comment: bool,
    edit: bool,
    status: bool,
    expires_at_ms: u64,
    token_last4: String,
    port: u16,
}

type PendingReply = oneshot::Sender<Result<serde_json::Value, String>>;

pub struct AiAccessState {
    projects: Mutex<HashMap<String, ProjectAccess>>,
    // project_id -> window_label, kept current by the frontend calling
    // ai_access_note_active_project whenever a window's own active
    // project changes (including to None when it switches away) -- lets
    // a tool call prefer a window that already has this project's live
    // state loaded (so its UI updates immediately, for free) over the
    // "headless" doc-level read/write path a background call falls back
    // to when nothing has it open right now.
    active_windows: Mutex<HashMap<String, String>>,
    pending: Mutex<HashMap<String, PendingReply>>,
}

impl Default for AiAccessState {
    fn default() -> Self {
        Self {
            projects: Mutex::new(HashMap::new()),
            active_windows: Mutex::new(HashMap::new()),
            pending: Mutex::new(HashMap::new()),
        }
    }
}

#[tauri::command]
pub fn ai_access_enable(
    state: tauri::State<'_, AiAccessState>,
    project_id: String,
    comment: bool,
    edit: bool,
    status: bool,
) -> EnableResponse {
    let token = gen_token();
    let expires_at_ms = now_ms() + RENEW_MS;
    state.projects.lock().unwrap().insert(
        project_id,
        ProjectAccess {
            token: token.clone(),
            scopes: AiScopes { comment, edit, status },
            expires_at_ms,
        },
    );
    EnableResponse { port: PORT, token, expires_at_ms }
}

// Flips one of the 3 scope checkboxes on an ALREADY-enabled project --
// deliberately separate from ai_access_enable, which always mints a
// fresh token/expiry: a scope tweak must not silently invalidate an
// MCP client's already-connected token or reset its countdown, the way
// calling ai_access_enable again would.
#[tauri::command]
pub fn ai_access_set_scopes(
    state: tauri::State<'_, AiAccessState>,
    project_id: String,
    comment: bool,
    edit: bool,
    status: bool,
) -> Result<(), String> {
    let mut projects = state.projects.lock().unwrap();
    let access = projects
        .get_mut(&project_id)
        .ok_or_else(|| "AI access is not enabled for this project".to_string())?;
    access.scopes = AiScopes { comment, edit, status };
    Ok(())
}

#[tauri::command]
pub fn ai_access_disable(state: tauri::State<'_, AiAccessState>, project_id: String) {
    // Removing the entry entirely (not just flipping a flag) means a
    // request arriving mid-flight with the old token 404s immediately --
    // "revoking invalidates the token immediately," per the handoff,
    // not just "the UI stops showing it."
    state.projects.lock().unwrap().remove(&project_id);
}

#[tauri::command]
pub fn ai_access_renew(
    state: tauri::State<'_, AiAccessState>,
    project_id: String,
) -> Result<u64, String> {
    let mut projects = state.projects.lock().unwrap();
    let access = projects
        .get_mut(&project_id)
        .ok_or_else(|| "AI access is not enabled for this project".to_string())?;
    access.expires_at_ms = now_ms() + RENEW_MS;
    Ok(access.expires_at_ms)
}

// Returns the real, unmasked token on demand -- used ONLY by the
// settings panel's Copy button (fetch -> clipboard write -> discard),
// never stored in component state, so the UI itself only ever displays
// the masked last-4 form (ai_access_get_state) while Copy still always
// works, including after the panel's been reopened long after enabling.
#[tauri::command]
pub fn ai_access_get_token(
    state: tauri::State<'_, AiAccessState>,
    project_id: String,
) -> Option<String> {
    state.projects.lock().unwrap().get(&project_id).map(|a| a.token.clone())
}

#[tauri::command]
pub fn ai_access_get_state(
    state: tauri::State<'_, AiAccessState>,
    project_id: String,
) -> AiAccessStateView {
    let mut projects = state.projects.lock().unwrap();
    // Lazily expire on read, rather than needing a background timer --
    // the header chip/settings panel poll this periodically already (per
    // the handoff's own "disappears without a reload" requirement), so
    // the next poll after expiry is indistinguishable from a real timer.
    if let Some(access) = projects.get(&project_id) {
        if !access.is_live() {
            projects.remove(&project_id);
        }
    }
    match projects.get(&project_id) {
        Some(access) => AiAccessStateView {
            enabled: true,
            comment: access.scopes.comment,
            edit: access.scopes.edit,
            status: access.scopes.status,
            expires_at_ms: access.expires_at_ms,
            token_last4: access.token.chars().rev().take(4).collect::<Vec<_>>().into_iter().rev().collect(),
            port: PORT,
        },
        None => AiAccessStateView {
            enabled: false,
            comment: false,
            edit: false,
            status: false,
            expires_at_ms: 0,
            token_last4: String::new(),
            port: PORT,
        },
    }
}

#[tauri::command]
pub fn ai_access_note_active_project(
    state: tauri::State<'_, AiAccessState>,
    window_label: String,
    project_id: Option<String>,
) {
    let mut active = state.active_windows.lock().unwrap();
    // Drop any stale forward-mapping entries this window previously held
    // for a DIFFERENT project before recording its new one -- a window
    // only ever has one project active at a time.
    active.retain(|_, w| w != &window_label);
    if let Some(pid) = project_id {
        active.insert(pid, window_label);
    }
}

// The reply half of the "ask the frontend, await its answer" bridge --
// called from the webview's own `ai-access:call` listener once it's
// finished handling a tool call (success or failure either one), keyed
// by the request_id the original `ai-access:call` event carried.
#[tauri::command]
pub fn ai_access_tool_result(
    state: tauri::State<'_, AiAccessState>,
    request_id: String,
    result: Option<serde_json::Value>,
    error: Option<String>,
) {
    if let Some(sender) = state.pending.lock().unwrap().remove(&request_id) {
        let _ = sender.send(match error {
            Some(e) => Err(e),
            None => Ok(result.unwrap_or(serde_json::Value::Null)),
        });
    }
}

// Emits a tool call into whichever window can best serve it, and awaits
// the correlated reply -- the one piece of real cross-thread
// coordination this module needs, since rmcp's tool handlers run on a
// tokio task with no direct line back to this request's own caller.
async fn dispatch_to_webview(
    app: &AppHandle,
    state: &AiAccessState,
    project_id: &str,
    scopes: &AiScopes,
    tool: &str,
    args: serde_json::Value,
) -> Result<serde_json::Value, String> {
    let request_id = uuid_v4_like();
    let (tx, rx) = oneshot::channel();
    state.pending.lock().unwrap().insert(request_id.clone(), tx);

    let target_window = state
        .active_windows
        .lock()
        .unwrap()
        .get(project_id)
        .cloned()
        .or_else(|| app.webview_windows().keys().next().cloned());

    let Some(target_window) = target_window else {
        state.pending.lock().unwrap().remove(&request_id);
        return Err("Wigwag has no open window to handle this request".to_string());
    };

    let payload = serde_json::json!({
        "requestId": request_id,
        "projectId": project_id,
        "scopes": { "comment": scopes.comment, "edit": scopes.edit, "status": scopes.status },
        "tool": tool,
        "args": args,
    });
    if let Some(window) = app.get_webview_window(&target_window) {
        if let Err(e) = window.emit("ai-access:call", payload) {
            state.pending.lock().unwrap().remove(&request_id);
            return Err(e.to_string());
        }
    } else {
        state.pending.lock().unwrap().remove(&request_id);
        return Err("Target window is no longer open".to_string());
    }

    match tokio::time::timeout(CALL_TIMEOUT, rx).await {
        Ok(Ok(result)) => result,
        Ok(Err(_)) => Err("Wigwag window closed before replying".to_string()),
        Err(_) => {
            state.pending.lock().unwrap().remove(&request_id);
            Err("Timed out waiting for Wigwag to respond".to_string())
        }
    }
}

// crypto::randomUUID-equivalent without pulling in a whole uuid crate
// dependency just for request correlation -- collision risk is a
// non-issue at this call volume (a handful of concurrent tool calls from
// one MCP client), this only ever needs to be locally unique for the
// lifetime of one in-flight request.
fn uuid_v4_like() -> String {
    let mut bytes = [0u8; 16];
    rand::thread_rng().fill_bytes(&mut bytes);
    bytes.iter().map(|b| format!("{:02x}", b)).collect()
}

#[derive(Clone)]
struct WigwagMcpServer {
    app: AppHandle,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct GetIssueParams {
    issue_id: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct AddCommentParams {
    issue_id: String,
    text: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct CreateIssueParams {
    title: String,
}

#[derive(Debug, Deserialize, schemars::JsonSchema)]
struct EditFieldParams {
    issue_id: String,
    field_id: String,
    value: serde_json::Value,
}

// Scope enforcement happens project-side (inside the webview handler,
// which is the only place that actually knows a field's type and
// therefore whether it counts as "status & labels" or plain "edit") --
// this function only checks that access is enabled at all and resolves
// the project id + token from the request path, the one thing the
// webview side can't see for itself.
// Live-reported (Tom): every real request came back "Invalid or missing
// token" even with the generated token clearly present in the MCP config
// URL. Root cause -- the connection string this app hands out
// (ai_access_enable's own connectionString, src/wigwag-app.js) has always
// been `.../mcp/<project>?token=<token>`, a URL query parameter, since
// that's the only credential a client that just takes "a server URL" (no
// separate auth-header field) can actually carry -- but this function
// only ever checked the Authorization header, which nothing was sending.
// Now accepts either: the header first (for a client that does support
// one), the `token` query parameter otherwise (gen_token()'s own output
// is plain lowercase hex, so no percent-decoding is ever needed here).
// Pulled out as its own pure function, independent of http::request::Parts,
// so it's unit-testable without a real request/AppHandle.
fn resolve_request_token<'a>(auth_header: Option<&'a str>, query: Option<&'a str>) -> &'a str {
    let header_token = auth_header.and_then(|v| v.strip_prefix("Bearer ")).unwrap_or("");
    if !header_token.is_empty() {
        return header_token;
    }
    query
        .and_then(|q| q.split('&').find_map(|pair| pair.strip_prefix("token=")))
        .unwrap_or("")
}

fn authorize(
    app: &AppHandle,
    parts: &http::request::Parts,
) -> Result<(String, AiScopes), CallToolResult> {
    let project_id = parts
        .uri
        .path()
        .strip_prefix("/mcp/")
        .map(|s| s.trim_end_matches('/').to_string())
        .filter(|s| !s.is_empty());
    let Some(project_id) = project_id else {
        return Err(CallToolResult::error(vec![ContentBlock::text(
            "No project specified in the connection URL".to_string(),
        )]));
    };
    let token = resolve_request_token(
        parts.headers.get(http::header::AUTHORIZATION).and_then(|v| v.to_str().ok()),
        parts.uri.query(),
    );

    let state = app.state::<AiAccessState>();
    let mut projects = state.projects.lock().unwrap();
    if let Some(access) = projects.get(&project_id) {
        if !access.is_live() {
            projects.remove(&project_id);
            return Err(CallToolResult::error(vec![ContentBlock::text(
                "AI access for this project has expired".to_string(),
            )]));
        }
        if access.token != token {
            return Err(CallToolResult::error(vec![ContentBlock::text(
                "Invalid or missing token".to_string(),
            )]));
        }
        Ok((project_id, access.scopes.clone()))
    } else {
        Err(CallToolResult::error(vec![ContentBlock::text(
            "AI access is not enabled for this project".to_string(),
        )]))
    }
}

fn to_tool_result(value: Result<serde_json::Value, String>) -> CallToolResult {
    match value {
        Ok(v) => CallToolResult::success(vec![ContentBlock::text(
            serde_json::to_string_pretty(&v).unwrap_or_else(|_| v.to_string()),
        )]),
        Err(e) => CallToolResult::error(vec![ContentBlock::text(e)]),
    }
}

#[tool_router(server_handler)]
impl WigwagMcpServer {
    #[tool(description = "List every issue in this project (id, title, and key field values).")]
    async fn list_issues(&self, McpExtension(parts): McpExtension<http::request::Parts>) -> CallToolResult {
        let (project_id, scopes) = match authorize(&self.app, &parts) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let state = self.app.state::<AiAccessState>();
        let result = dispatch_to_webview(&self.app, &state, &project_id, &scopes, "list_issues", serde_json::json!({})).await;
        to_tool_result(result)
    }

    #[tool(description = "Get one issue's full field values and recent comments by id.")]
    async fn get_issue(
        &self,
        McpExtension(parts): McpExtension<http::request::Parts>,
        Parameters(params): Parameters<GetIssueParams>,
    ) -> CallToolResult {
        let (project_id, scopes) = match authorize(&self.app, &parts) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let state = self.app.state::<AiAccessState>();
        let result = dispatch_to_webview(
            &self.app,
            &state,
            &project_id,
            &scopes,
            "get_issue",
            serde_json::json!({ "issueId": params.issue_id }),
        )
        .await;
        to_tool_result(result)
    }

    #[tool(description = "Add a comment to an issue. Requires the 'Comment on issues' scope.")]
    async fn add_comment(
        &self,
        McpExtension(parts): McpExtension<http::request::Parts>,
        Parameters(params): Parameters<AddCommentParams>,
    ) -> CallToolResult {
        let (project_id, scopes) = match authorize(&self.app, &parts) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let state = self.app.state::<AiAccessState>();
        let result = dispatch_to_webview(
            &self.app,
            &state,
            &project_id,
            &scopes,
            "add_comment",
            serde_json::json!({ "issueId": params.issue_id, "text": params.text }),
        )
        .await;
        to_tool_result(result)
    }

    #[tool(description = "Create a new issue. Requires the 'Create & edit issues' scope.")]
    async fn create_issue(
        &self,
        McpExtension(parts): McpExtension<http::request::Parts>,
        Parameters(params): Parameters<CreateIssueParams>,
    ) -> CallToolResult {
        let (project_id, scopes) = match authorize(&self.app, &parts) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let state = self.app.state::<AiAccessState>();
        let result = dispatch_to_webview(
            &self.app,
            &state,
            &project_id,
            &scopes,
            "create_issue",
            serde_json::json!({ "title": params.title }),
        )
        .await;
        to_tool_result(result)
    }

    #[tool(
        description = "Set one field's value on an issue. Requires 'Create & edit issues' for most fields, or 'Change status & labels' specifically for select/multiselect-type fields."
    )]
    async fn edit_field(
        &self,
        McpExtension(parts): McpExtension<http::request::Parts>,
        Parameters(params): Parameters<EditFieldParams>,
    ) -> CallToolResult {
        let (project_id, scopes) = match authorize(&self.app, &parts) {
            Ok(v) => v,
            Err(e) => return e,
        };
        let state = self.app.state::<AiAccessState>();
        let result = dispatch_to_webview(
            &self.app,
            &state,
            &project_id,
            &scopes,
            "edit_field",
            serde_json::json!({ "issueId": params.issue_id, "fieldId": params.field_id, "value": params.value }),
        )
        .await;
        to_tool_result(result)
    }
}

// Started once, in main.rs's .setup() -- one server for the whole app's
// lifetime (not one per project): simpler, and "short-lived" already
// means "scoped to the app being open," not "the listener itself
// restarts on every toggle." Every enabled project is served under
// /mcp/<project_id> on the SAME StreamableHttpService instance; a
// project with no (or an expired) grant 404s via authorize() above
// regardless of what token is presented.
pub fn spawn_server(app: AppHandle) {
    tauri::async_runtime::spawn(async move {
        let service = StreamableHttpService::new(
            move || Ok(WigwagMcpServer { app: app.clone() }),
            LocalSessionManager::default().into(),
            StreamableHttpServerConfig::default(),
        );
        let router = axum::Router::new().route_service("/mcp/{project_id}", service);
        match tokio::net::TcpListener::bind(("127.0.0.1", PORT)).await {
            Ok(listener) => {
                let _ = axum::serve(listener, router).await;
            }
            Err(e) => {
                eprintln!("[wigwag] AI access: failed to bind 127.0.0.1:{}: {}", PORT, e);
            }
        }
    });
}

#[cfg(test)]
mod tests {
    use super::resolve_request_token;

    #[test]
    fn reads_token_from_the_query_string_the_real_connection_string_actually_uses() {
        assert_eq!(resolve_request_token(None, Some("token=abc123")), "abc123");
    }

    #[test]
    fn query_token_stops_at_a_following_param_and_ignores_an_unrelated_one_before_it() {
        assert_eq!(resolve_request_token(None, Some("foo=bar&token=abc123&baz=qux")), "abc123");
    }

    #[test]
    fn prefers_a_real_bearer_header_over_the_query_string_when_both_are_present() {
        assert_eq!(resolve_request_token(Some("Bearer fromheader"), Some("token=fromquery")), "fromheader");
    }

    #[test]
    fn falls_back_to_the_query_string_when_the_header_is_present_but_empty() {
        assert_eq!(resolve_request_token(Some("Bearer "), Some("token=fromquery")), "fromquery");
    }

    #[test]
    fn empty_when_neither_a_header_nor_a_query_token_is_present() {
        assert_eq!(resolve_request_token(None, None), "");
        assert_eq!(resolve_request_token(None, Some("foo=bar")), "");
    }

    #[test]
    fn a_non_bearer_header_is_not_mistaken_for_a_real_token() {
        assert_eq!(resolve_request_token(Some("Basic abc123"), Some("token=fromquery")), "fromquery");
    }
}

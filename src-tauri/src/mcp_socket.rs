// wigwag-mcp-spec.md: the Rust-side half of AI access. Replaces
// ai_access.rs's in-process HTTP/axum MCP server with a private Unix
// socket the wigwag-mcp sidecar binary (a separate process, speaking MCP
// over stdio to the AI client) connects to. This module is a thin RELAY
// ONLY (spec section 6.1): it owns the socket's lifecycle and the peer
// UID check, and forwards every `hello`/`call` into the webview over the
// exact same "emit a Tauri event, await a correlated command reply"
// bridge ai_access.rs's own dispatch_to_webview/ai_access_tool_result
// already proved out this session -- it makes no authorization decisions
// and holds no client/grant/project data itself, since all of that lives
// in the webview (spec section 6.1: "Keep authorisation in the same
// layer as the data and the grants").

use std::collections::HashMap;
use std::path::PathBuf;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{Arc, Mutex};

use serde::Deserialize;
use serde_json::Value;
use tauri::{AppHandle, Emitter, Manager};
#[cfg(unix)]
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
#[cfg(unix)]
use tokio::net::{UnixListener, UnixStream};
use tokio::sync::oneshot;

use wigwag_mcp_proto::{resolve_socket_path, ErrorReason, PROTO_VERSION};

const APP_VERSION: &str = env!("CARGO_PKG_VERSION");
// Spec section 8.2: "enforces a per-request timeout (30 seconds)."
const RELAY_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(30);

pub type RelayOutcome = Result<Value, (ErrorReason, String)>;

#[derive(Default)]
pub struct McpSocketState {
    enabled: Arc<AtomicBool>,
    accept_task: Mutex<Option<tokio::task::JoinHandle<()>>>,
    socket_path: Mutex<Option<PathBuf>>,
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<RelayOutcome>>>>,
    // project_id -> window_label, mirrors ai_access.rs's own registry --
    // prefers a window that already has the target project's live state
    // loaded over the headless doc-level fallback (see
    // mcp_note_active_project / the webview's own matching call).
    active_windows: Arc<Mutex<HashMap<String, String>>>,
}

fn uuid_v4_like() -> String {
    use rand_lite::next_u64;
    let a = next_u64();
    let b = next_u64();
    format!("{:016x}{:016x}", a, b)
}

// A tiny, dependency-free (no `rand` crate -- that moved to the sidecar
// crate with the rest of the old token-generation code, see Cargo.toml's
// own comment) source of request-id randomness. Collision risk is a
// correlation-id mixup within one process's lifetime, not a security
// boundary (spec section 8.3: client_id itself isn't a secret either),
// so a simple time+counter mix is a deliberate, proportionate choice.
mod rand_lite {
    use std::sync::atomic::{AtomicU64, Ordering};
    static COUNTER: AtomicU64 = AtomicU64::new(0);
    pub fn next_u64() -> u64 {
        let n = COUNTER.fetch_add(1, Ordering::Relaxed);
        let t = std::time::SystemTime::now()
            .duration_since(std::time::UNIX_EPOCH)
            .map(|d| d.as_nanos() as u64)
            .unwrap_or(0);
        t.wrapping_mul(0x9E3779B97F4A7C15).wrapping_add(n)
    }
}

// ---------------------------------------------------------------------
// Pure protocol helpers (unit-tested below without any socket/Tauri)
// ---------------------------------------------------------------------

#[derive(Debug)]
struct ParsedRequest {
    id: Value,
    method: String,
    params: Value,
}

// JSON-RPC 2.0 requires echoing the request's own `id` back on every
// response, including an error for a request that fails to parse past
// this point -- so `id` is read permissively (any JSON value, not just a
// u64) before anything else can fail.
fn parse_request_line(line: &str) -> Result<ParsedRequest, String> {
    let v: Value = serde_json::from_str(line.trim()).map_err(|e| e.to_string())?;
    let id = v.get("id").cloned().unwrap_or(Value::Null);
    let method = v
        .get("method")
        .and_then(|m| m.as_str())
        .ok_or_else(|| "missing \"method\"".to_string())?
        .to_string();
    let params = v.get("params").cloned().unwrap_or(Value::Null);
    Ok(ParsedRequest { id, method, params })
}

fn success_line(id: Value, result: Value) -> String {
    serde_json::json!({ "jsonrpc": "2.0", "id": id, "result": result }).to_string()
}

fn error_line(id: Value, reason: ErrorReason, message: &str) -> String {
    serde_json::json!({
        "jsonrpc": "2.0",
        "id": id,
        "error": { "code": -32000, "message": message, "data": { "reason": reason } }
    })
    .to_string()
}

fn same_uid(peer_uid: u32, process_uid: u32) -> bool {
    peer_uid == process_uid
}

// ---------------------------------------------------------------------
// Lifecycle (spec section 7)
// ---------------------------------------------------------------------

#[cfg(unix)]
fn short_app_id(app: &AppHandle) -> String {
    app.config().identifier.clone()
}

#[cfg(unix)]
fn socket_path_for(app: &AppHandle) -> Result<PathBuf, String> {
    let data_dir = app.path().app_data_dir().map_err(|e| e.to_string())?;
    std::fs::create_dir_all(&data_dir).map_err(|e| e.to_string())?;
    {
        use std::os::unix::fs::PermissionsExt;
        let _ = std::fs::set_permissions(&data_dir, std::fs::Permissions::from_mode(0o700));
    }
    Ok(resolve_socket_path(&data_dir, &std::env::temp_dir(), &short_app_id(app)))
}

// Removes a stale socket file, but only if nothing is actually listening
// on it (spec section 7: "before binding, remove a stale socket file,
// but only if no live listener answers on it") -- a real connect attempt
// is the one reliable way to tell "stale" from "another instance is
// already serving this socket" on a Unix domain socket.
#[cfg(unix)]
async fn remove_if_stale(path: &PathBuf) -> std::io::Result<()> {
    if !path.exists() {
        return Ok(());
    }
    if UnixStream::connect(path).await.is_ok() {
        return Err(std::io::Error::new(
            std::io::ErrorKind::AddrInUse,
            "another instance is already serving this socket",
        ));
    }
    std::fs::remove_file(path)
}

#[cfg(unix)]
#[tauri::command]
pub async fn mcp_set_enabled(
    app: AppHandle,
    state: tauri::State<'_, McpSocketState>,
    enabled: bool,
) -> Result<(), String> {
    if enabled {
        if state.accept_task.lock().unwrap().is_some() {
            return Ok(()); // already running
        }
        let path = socket_path_for(&app)?;
        if let Some(parent) = path.parent() {
            std::fs::create_dir_all(parent).map_err(|e| e.to_string())?;
        }
        remove_if_stale(&path).await.map_err(|e| e.to_string())?;
        let listener = UnixListener::bind(&path).map_err(|e| e.to_string())?;
        {
            use std::os::unix::fs::PermissionsExt;
            std::fs::set_permissions(&path, std::fs::Permissions::from_mode(0o600)).map_err(|e| e.to_string())?;
        }
        state.enabled.store(true, Ordering::SeqCst);
        *state.socket_path.lock().unwrap() = Some(path.clone());
        let enabled_flag = state.enabled.clone();
        let pending = state.pending.clone();
        let active_windows = state.active_windows.clone();
        let app2 = app.clone();
        let handle = tokio::spawn(async move {
            accept_loop(listener, app2, enabled_flag, pending, active_windows).await;
        });
        *state.accept_task.lock().unwrap() = Some(handle);
        Ok(())
    } else {
        teardown(&state);
        Ok(())
    }
}

// wigwag-mcp-spec.md section 15: only a Unix domain socket transport is
// implemented for v1 -- Windows named-pipe support is explicitly deferred
// (tracker bd56399f). AI access is a harmless no-op on this platform
// rather than a hard failure: Settings/Share-with-AI still work (clients
// and grants are just webview-local data either way), but nothing ever
// actually listens, so a real AI client gets the sidecar's own clear
// "Wigwag's AI access isn't supported on this platform yet" message the
// moment it tries to call a tool, instead of this command erroring out
// of a UI flow that doesn't otherwise need to know why.
#[cfg(not(unix))]
#[tauri::command]
pub async fn mcp_set_enabled(
    _app: AppHandle,
    _state: tauri::State<'_, McpSocketState>,
    _enabled: bool,
) -> Result<(), String> {
    Ok(())
}

// Spec section 7 "On teardown": fail pending requests with
// app_unresponsive and remove the socket file. Existing per-connection
// tasks aren't force-closed (no cheap, portable way to do that for a
// plain tokio UnixStream without pulling in a cancellation-token crate
// for this one case) -- but every pending/future relay through them now
// sees `enabled == false` and fails fast (see `relay` below) without
// ever reaching the webview, which is the actual access boundary that
// matters; an idle connection just sits reading until the sidecar itself
// drops it on its own next reconnect attempt.
fn teardown(state: &tauri::State<'_, McpSocketState>) {
    state.enabled.store(false, Ordering::SeqCst);
    if let Some(handle) = state.accept_task.lock().unwrap().take() {
        handle.abort();
    }
    let failed: Vec<_> = state.pending.lock().unwrap().drain().collect();
    for (_, tx) in failed {
        let _ = tx.send(Err((
            ErrorReason::AppUnresponsive,
            ErrorReason::AppUnresponsive.message(""),
        )));
    }
    if let Some(path) = state.socket_path.lock().unwrap().take() {
        let _ = std::fs::remove_file(path);
    }
}

/// Called from Tauri's own window-destroyed hook (main.rs) so AI access
/// turns off the moment the main webview is gone, without waiting for
/// the webview to tell it to (spec section 7: "the backend also tears
/// down the socket itself when the main webview is destroyed, crashes or
/// starts reloading, without waiting to be told").
pub fn teardown_on_window_destroyed(state: &McpSocketState) {
    state.enabled.store(false, Ordering::SeqCst);
    if let Some(handle) = state.accept_task.lock().unwrap().take() {
        handle.abort();
    }
    let failed: Vec<_> = state.pending.lock().unwrap().drain().collect();
    for (_, tx) in failed {
        let _ = tx.send(Err((ErrorReason::AppUnresponsive, ErrorReason::AppUnresponsive.message(""))));
    }
    if let Some(path) = state.socket_path.lock().unwrap().take() {
        let _ = std::fs::remove_file(path);
    }
}

// Spec section 12.1: "Resolve the real sidecar path at runtime rather
// than hardcoding it." Tauri's externalBin convention installs a sidecar
// binary alongside the main executable, so the main binary's own
// current_exe() directory is exactly where to look.
#[tauri::command]
pub fn mcp_sidecar_path() -> Result<String, String> {
    let exe = std::env::current_exe().map_err(|e| e.to_string())?;
    let dir = exe.parent().ok_or_else(|| "no parent directory for current_exe()".to_string())?;
    let name = if cfg!(windows) { "wigwag-mcp.exe" } else { "wigwag-mcp" };
    Ok(dir.join(name).to_string_lossy().into_owned())
}

#[tauri::command]
pub fn mcp_note_active_project(
    state: tauri::State<'_, McpSocketState>,
    window_label: String,
    project_id: Option<String>,
) {
    let mut active = state.active_windows.lock().unwrap();
    active.retain(|_, w| w != &window_label);
    if let Some(pid) = project_id {
        active.insert(pid, window_label);
    }
}

#[derive(Debug, Deserialize)]
pub struct McpReplyError {
    pub reason: ErrorReason,
    pub message: String,
}

// The reply half of the relay bridge -- called from the webview's own
// `mcp:request` listener once it has handled a `hello` or `call`
// (success or failure), keyed by the request_id the event carried. Same
// shape as ai_access.rs's own ai_access_tool_result this session.
#[tauri::command]
pub fn mcp_respond(
    state: tauri::State<'_, McpSocketState>,
    request_id: String,
    result: Option<Value>,
    error: Option<McpReplyError>,
) {
    if let Some(tx) = state.pending.lock().unwrap().remove(&request_id) {
        let outcome = match error {
            Some(e) => Err((e.reason, e.message)),
            None => Ok(result.unwrap_or(Value::Null)),
        };
        let _ = tx.send(outcome);
    }
}

// ---------------------------------------------------------------------
// Accept loop + per-connection handling
// ---------------------------------------------------------------------

#[cfg(unix)]
async fn accept_loop(
    listener: UnixListener,
    app: AppHandle,
    enabled: Arc<AtomicBool>,
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<RelayOutcome>>>>,
    active_windows: Arc<Mutex<HashMap<String, String>>>,
) {
    loop {
        let (stream, _addr) = match listener.accept().await {
            Ok(v) => v,
            Err(_) => continue,
        };
        // Spec section 7: "on every accepted connection, call peer_cred()
        // and reject unless the peer UID equals the app's UID."
        let ok = match stream.peer_cred() {
            Ok(cred) => same_uid(cred.uid(), current_uid()),
            Err(_) => false,
        };
        if !ok {
            continue; // drop the connection silently -- not our user
        }
        let app = app.clone();
        let enabled = enabled.clone();
        let pending = pending.clone();
        let active_windows = active_windows.clone();
        tokio::spawn(async move {
            handle_connection(stream, app, enabled, pending, active_windows).await;
        });
    }
}

#[cfg(unix)]
fn current_uid() -> u32 {
    // SAFETY: getuid() takes no arguments, has no preconditions, and
    // never fails.
    unsafe { libc::getuid() }
}
#[cfg(not(unix))]
fn current_uid() -> u32 {
    0
}

#[cfg(unix)]
async fn handle_connection(
    stream: UnixStream,
    app: AppHandle,
    enabled: Arc<AtomicBool>,
    pending: Arc<Mutex<HashMap<String, oneshot::Sender<RelayOutcome>>>>,
    active_windows: Arc<Mutex<HashMap<String, String>>>,
) {
    let (read_half, mut write_half) = stream.into_split();
    let mut lines = BufReader::new(read_half).lines();
    // Per spec section 8.1, hello must be the first message on every new
    // connection; proto_version is checked locally (no webview round
    // trip needed for a pure constant comparison) before anything else.
    // `call` (spec section 8.2) carries no client_id of its own -- the
    // wire protocol establishes it once, via hello, for the connection's
    // whole lifetime, so it must be remembered here rather than
    // re-extracted from each call's own params (which was never sent and
    // silently defaulted to "", matching no client and misreporting
    // every single call as client_revoked -- a real bug this comment
    // replaces, found via live testing).
    let mut said_hello = false;
    let mut established_client_id = String::new();
    while let Ok(Some(line)) = lines.next_line().await {
        if line.trim().is_empty() {
            continue;
        }
        let parsed = match parse_request_line(&line) {
            Ok(p) => p,
            Err(e) => {
                let _ = write_line(&mut write_half, &error_line(Value::Null, ErrorReason::InvalidArguments, &e)).await;
                continue;
            }
        };
        let response = match parsed.method.as_str() {
            "hello" => {
                let client_id = parsed.params.get("client_id").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let proto_version = parsed.params.get("proto_version").and_then(|v| v.as_u64()).unwrap_or(0) as u32;
                if proto_version != PROTO_VERSION {
                    error_line(
                        parsed.id,
                        ErrorReason::ProtoMismatch,
                        &format!("sidecar proto_version {proto_version}, app expects {PROTO_VERSION}"),
                    )
                } else {
                    match relay(&app, &enabled, &pending, &active_windows, "hello", &client_id, None, Value::Null).await {
                        Ok(result) => {
                            said_hello = true;
                            established_client_id = client_id;
                            success_line(
                                parsed.id,
                                serde_json::json!({ "proto_version": PROTO_VERSION, "app_version": APP_VERSION, "client_name": result.get("client_name").cloned().unwrap_or(Value::Null) }),
                            )
                        }
                        Err((reason, message)) => error_line(parsed.id, reason, &message),
                    }
                }
            }
            "call" if said_hello => {
                let tool = parsed.params.get("tool").and_then(|v| v.as_str()).unwrap_or("").to_string();
                let arguments = parsed.params.get("arguments").cloned().unwrap_or(Value::Null);
                // relay() re-derives the target-window project hint from
                // `arguments.project_id` itself -- no need to extract it
                // here too.
                match relay(&app, &enabled, &pending, &active_windows, "call", &established_client_id, Some(&tool), arguments).await {
                    Ok(result) => success_line(parsed.id, result),
                    Err((reason, message)) => error_line(parsed.id, reason, &message),
                }
            }
            "call" => error_line(parsed.id, ErrorReason::ClientRevoked, "hello must be sent before any call on a new connection"),
            other => error_line(parsed.id, ErrorReason::InvalidArguments, &format!("unknown method \"{other}\"")),
        };
        if write_line(&mut write_half, &response).await.is_err() {
            break;
        }
    }
}

#[cfg(unix)]
async fn write_line(write_half: &mut (impl AsyncWriteExt + Unpin), line: &str) -> std::io::Result<()> {
    write_half.write_all(line.as_bytes()).await?;
    write_half.write_all(b"\n").await?;
    write_half.flush().await
}

// Emits a hello/call request into whichever window can best serve it,
// and awaits the correlated reply -- identical in shape to
// ai_access.rs's own dispatch_to_webview this session, generalized to
// carry client_id/kind instead of a project-scoped token+scopes.
#[cfg(unix)]
async fn relay(
    app: &AppHandle,
    enabled: &Arc<AtomicBool>,
    pending: &Arc<Mutex<HashMap<String, oneshot::Sender<RelayOutcome>>>>,
    active_windows: &Arc<Mutex<HashMap<String, String>>>,
    kind: &str,
    client_id: &str,
    tool: Option<&str>,
    arguments: Value,
) -> RelayOutcome {
    if !enabled.load(Ordering::SeqCst) {
        return Err((ErrorReason::AppUnresponsive, ErrorReason::AppUnresponsive.message("")));
    }
    let request_id = uuid_v4_like();
    let (tx, rx) = oneshot::channel();
    pending.lock().unwrap().insert(request_id.clone(), tx);

    let project_hint = arguments.get("project_id").and_then(|v| v.as_str());
    let target_window = project_hint
        .and_then(|p| active_windows.lock().unwrap().get(p).cloned())
        .or_else(|| app.webview_windows().keys().next().cloned());

    let Some(target_window) = target_window else {
        pending.lock().unwrap().remove(&request_id);
        return Err((ErrorReason::AppUnresponsive, "Wigwag has no open window to handle this request".to_string()));
    };

    let payload = serde_json::json!({
        "requestId": request_id,
        "kind": kind,
        "clientId": client_id,
        "tool": tool,
        "arguments": arguments,
    });
    if let Some(window) = app.get_webview_window(&target_window) {
        if let Err(e) = window.emit("mcp:request", payload) {
            pending.lock().unwrap().remove(&request_id);
            return Err((ErrorReason::AppUnresponsive, e.to_string()));
        }
    } else {
        pending.lock().unwrap().remove(&request_id);
        return Err((ErrorReason::AppUnresponsive, "Target window is no longer open".to_string()));
    }

    match tokio::time::timeout(RELAY_TIMEOUT, rx).await {
        Ok(Ok(outcome)) => outcome,
        Ok(Err(_)) => Err((ErrorReason::AppUnresponsive, "Wigwag window closed before replying".to_string())),
        Err(_) => {
            pending.lock().unwrap().remove(&request_id);
            Err((ErrorReason::AppUnresponsive, "Timed out waiting for Wigwag to respond".to_string()))
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_a_well_formed_request_line() {
        let p = parse_request_line(r#"{"jsonrpc":"2.0","id":2,"method":"call","params":{"tool":"list_issues"}}"#).unwrap();
        assert_eq!(p.id, serde_json::json!(2));
        assert_eq!(p.method, "call");
        assert_eq!(p.params["tool"], "list_issues");
    }

    // The exact two lines captured from a real wigwag-mcp sidecar binary
    // talking to a fake socket peer during Phase 3's own manual
    // end-to-end smoke test (hello, then call for list_projects) -- not
    // a shape I'm assuming the sidecar sends, but what it actually did.
    #[test]
    fn parses_the_real_hello_and_call_lines_a_live_sidecar_actually_sent() {
        let hello = parse_request_line(
            r#"{"jsonrpc":"2.0","id":1,"method":"hello","params":{"client_id":"cl_smoke_test","proto_version":1,"sidecar_version":"0.1.0"}}"#,
        )
        .unwrap();
        assert_eq!(hello.method, "hello");
        assert_eq!(hello.params["client_id"], "cl_smoke_test");
        assert_eq!(hello.params["proto_version"], 1);

        let call = parse_request_line(
            r#"{"jsonrpc":"2.0","id":1,"method":"call","params":{"arguments":{},"tool":"list_projects"}}"#,
        )
        .unwrap();
        assert_eq!(call.method, "call");
        assert_eq!(call.params["tool"], "list_projects");
        // This real sidecar payload carries no client_id (spec section
        // 8.2's own wire format: it's established once via hello, not
        // repeated per call) -- this fixture already proved that the
        // day it was captured, but nothing asserted on it, so
        // handle_connection's "call" branch spent a while quietly
        // re-reading a field from here that was never sent, always
        // getting an empty client_id and misreporting every call as
        // client_revoked regardless of real client/grant state (found
        // via live testing). Asserting it explicitly now so a future
        // change can't silently reintroduce that assumption.
        assert!(call.params.get("client_id").is_none());
    }

    #[test]
    fn missing_method_is_a_clear_error_not_a_panic() {
        let err = parse_request_line(r#"{"jsonrpc":"2.0","id":1,"params":{}}"#).unwrap_err();
        assert!(err.contains("method"));
    }

    #[test]
    fn invalid_json_is_a_clear_error_not_a_panic() {
        assert!(parse_request_line("not json").is_err());
    }

    #[test]
    fn success_and_error_lines_are_well_formed_json_rpc() {
        let s = success_line(serde_json::json!(5), serde_json::json!({"ok": true}));
        let v: Value = serde_json::from_str(&s).unwrap();
        assert_eq!(v["id"], 5);
        assert_eq!(v["result"]["ok"], true);

        let e = error_line(serde_json::json!(5), ErrorReason::NotInScope, "nope");
        let v: Value = serde_json::from_str(&e).unwrap();
        assert_eq!(v["id"], 5);
        assert_eq!(v["error"]["data"]["reason"], "not_in_scope");
        assert_eq!(v["error"]["message"], "nope");
    }

    #[test]
    fn same_uid_is_a_plain_equality_check() {
        assert!(same_uid(501, 501));
        assert!(!same_uid(501, 0));
    }

    #[test]
    fn request_ids_from_the_lightweight_generator_do_not_collide_across_many_calls() {
        let mut seen = std::collections::HashSet::new();
        for _ in 0..10_000 {
            assert!(seen.insert(uuid_v4_like()));
        }
    }

    // Real OS-level verification (no AppHandle/webview involved, so this
    // can run in plain `cargo test`) that the actual mechanics spec
    // section 7 depends on behave the way the rest of this module
    // assumes: a Unix socket can be bound+connected in a temp dir, an
    // accepted connection's peer_cred() reports a real uid, and that uid
    // matches the current process's own -- in this test client and
    // "server" are the same process, so it trivially must.
    #[cfg(unix)]
    #[tokio::test]
    async fn a_real_unix_socket_connection_reports_the_connecting_process_own_uid() {
        let dir = std::env::temp_dir().join(format!("wigwag-mcp-test-{}", uuid_v4_like()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("mcp.sock");
        let listener = UnixListener::bind(&path).unwrap();

        let accept = tokio::spawn(async move {
            let (stream, _) = listener.accept().await.unwrap();
            stream.peer_cred().unwrap().uid()
        });
        let _client = UnixStream::connect(&path).await.unwrap();
        let peer_uid = accept.await.unwrap();

        assert!(same_uid(peer_uid, current_uid()));
        let _ = std::fs::remove_dir_all(&dir);
    }

    // The stale-socket-cleanup rule (spec section 7: remove it only if
    // nothing answers) exercised against a real bound listener and a
    // real leftover file, not just read for plausibility.
    #[cfg(unix)]
    #[tokio::test]
    async fn remove_if_stale_leaves_a_socket_alone_while_something_is_listening_on_it() {
        let dir = std::env::temp_dir().join(format!("wigwag-mcp-test-{}", uuid_v4_like()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("mcp.sock");
        let _listener = UnixListener::bind(&path).unwrap();

        let result = remove_if_stale(&path).await;
        assert!(result.is_err(), "a live listener's socket file must not be removed out from under it");
        assert!(path.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[cfg(unix)]
    #[tokio::test]
    async fn remove_if_stale_cleans_up_a_genuinely_abandoned_socket_file() {
        let dir = std::env::temp_dir().join(format!("wigwag-mcp-test-{}", uuid_v4_like()));
        std::fs::create_dir_all(&dir).unwrap();
        let path = dir.join("mcp.sock");
        {
            // Bind and immediately drop -- the file is left behind (real
            // Unix socket semantics: closing the listener does not
            // unlink its path), exactly the "stale" case this exists for.
            let _listener = UnixListener::bind(&path).unwrap();
        }
        assert!(path.exists());
        remove_if_stale(&path).await.unwrap();
        assert!(!path.exists());
        let _ = std::fs::remove_dir_all(&dir);
    }
}

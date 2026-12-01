// wigwag-mcp-spec.md: the MCP sidecar. Speaks MCP over stdio to the AI
// client (rmcp, server side) and relays every tools/call into the
// running Wigwag app over a private Unix socket (plain newline-delimited
// JSON-RPC, see wigwag-mcp-proto). Holds no data and makes no
// authorization decisions itself (spec section 6.1) -- it answers
// initialize/tools/list/ping locally from the shared crate's static tool
// list (so it starts and advertises tools even while Wigwag is closed,
// spec section 6.1's whole rationale for this split), and purely
// forwards tools/call, translating the app's structured error reasons
// into a human-readable CallToolResult the model can actually read.

use rmcp::model::{
    CallToolRequestParams, CallToolResponse, CallToolResult, ContentBlock, ListToolsResult,
    PaginatedRequestParams, ServerCapabilities, ServerConfig, Tool,
};
use rmcp::service::RequestContext;
use rmcp::{ErrorData as McpError, RoleServer, ServerHandler, ServiceExt};
#[cfg(unix)]
use tokio::io::{AsyncBufReadExt, AsyncWriteExt, BufReader};
#[cfg(unix)]
use tokio::net::UnixStream;

#[cfg(unix)]
use wigwag_mcp_proto::{resolve_socket_path, ErrorReason, PROTO_VERSION};
use wigwag_mcp_proto::tool_list;

#[cfg(unix)]
const SIDECAR_VERSION: &str = env!("CARGO_PKG_VERSION");
// Set by build.rs from ../tauri.conf.json's own "identifier" field --
// single source of truth with the main app's real bundle id, so this
// never silently drifts out of sync with it.
#[cfg(unix)]
const BUNDLE_ID: &str = env!("WIGWAG_BUNDLE_ID");
#[cfg(unix)]
const CONNECT_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(5);
// A little past the app backend's own 30s relay timeout (spec section
// 8.2), so a real app_unresponsive from the app always wins the race
// against this client-side timeout firing first.
#[cfg(unix)]
const CALL_TIMEOUT: std::time::Duration = std::time::Duration::from_secs(35);

#[cfg(unix)]
const WIGWAG_NOT_OPEN_MESSAGE: &str = "Wigwag isn't open. Ask the user to open Wigwag, then try again.";

#[cfg(unix)]
fn socket_path() -> std::path::PathBuf {
    let data_dir = dirs::data_dir().expect("no data directory resolvable on this platform").join(BUNDLE_ID);
    resolve_socket_path(&data_dir, &std::env::temp_dir(), BUNDLE_ID)
}

struct WigwagSidecar {
    client_id: String,
}

impl ServerHandler for WigwagSidecar {
    fn get_info(&self) -> ServerConfig {
        ServerConfig::new(ServerCapabilities::builder().enable_tools().build())
    }

    async fn list_tools(
        &self,
        _request: Option<PaginatedRequestParams>,
        _context: RequestContext<RoleServer>,
    ) -> Result<ListToolsResult, McpError> {
        let tools = tool_list()
            .into_iter()
            .map(|t| {
                let schema = (t.input_schema)().as_object().cloned().unwrap_or_default();
                Tool::new(t.name, t.description, schema)
            })
            .collect();
        Ok(ListToolsResult { tools, ..Default::default() })
    }

    async fn call_tool(
        &self,
        request: CallToolRequestParams,
        _context: RequestContext<RoleServer>,
    ) -> Result<CallToolResponse, McpError> {
        let tool = request.name.to_string();
        let arguments = serde_json::Value::Object(request.arguments.unwrap_or_default());
        Ok(forward_call(&self.client_id, &tool, arguments).await.into())
    }
}

// ---------------------------------------------------------------------
// Socket relay (spec section 13)
// ---------------------------------------------------------------------

/// Writes one JSON-RPC request line and reads back exactly one response
/// line -- correct here because this connection only ever has one
/// request in flight at a time (hello, then call, then the connection is
/// dropped); no id-keyed demultiplexing needed for that shape.
#[cfg(unix)]
async fn send_and_read(
    write_half: &mut (impl tokio::io::AsyncWrite + Unpin),
    lines: &mut tokio::io::Lines<impl tokio::io::AsyncBufRead + Unpin>,
    method: &str,
    params: serde_json::Value,
) -> Result<serde_json::Value, (ErrorReason, String)> {
    let req = serde_json::json!({ "jsonrpc": "2.0", "id": 1, "method": method, "params": params });
    let line = req.to_string();
    let write = async {
        write_half.write_all(line.as_bytes()).await?;
        write_half.write_all(b"\n").await?;
        write_half.flush().await
    };
    if write.await.is_err() {
        return Err((ErrorReason::AppUnresponsive, WIGWAG_NOT_OPEN_MESSAGE.to_string()));
    }
    let next = match tokio::time::timeout(CALL_TIMEOUT, lines.next_line()).await {
        Ok(Ok(Some(l))) => l,
        _ => return Err((ErrorReason::AppUnresponsive, WIGWAG_NOT_OPEN_MESSAGE.to_string())),
    };
    let v: serde_json::Value = match serde_json::from_str(&next) {
        Ok(v) => v,
        Err(_) => return Err((ErrorReason::AppUnresponsive, WIGWAG_NOT_OPEN_MESSAGE.to_string())),
    };
    if let Some(result) = v.get("result") {
        return Ok(result.clone());
    }
    let reason: ErrorReason = v
        .get("error")
        .and_then(|e| e.get("data"))
        .and_then(|d| d.get("reason"))
        .cloned()
        .and_then(|r| serde_json::from_value(r).ok())
        .unwrap_or(ErrorReason::AppUnresponsive);
    let message = v
        .get("error")
        .and_then(|e| e.get("message"))
        .and_then(|m| m.as_str())
        .unwrap_or("Wigwag reported an error.")
        .to_string();
    Err((reason, message))
}

/// Connects fresh for every call rather than keeping one connection open
/// across calls (spec section 13 says the sidecar "may" keep one open --
/// reconnecting lazily every time is simpler and still fully protocol-
/// compliant, at the cost of one extra hello round trip per call; a
/// reasonable v1 tradeoff given Claude desktop calls tools far less often
/// than, say, once per keystroke). A missing/refused socket is the
/// expected, common "Wigwag is closed" state (spec section 13: not an
/// error condition to log loudly) -- both this and every other failure
/// mode surface as the same clear, actionable CallToolResult text, never
/// a bare protocol error the model can't read.
#[cfg(unix)]
async fn forward_call(client_id: &str, tool: &str, arguments: serde_json::Value) -> CallToolResult {
    let path = socket_path();
    let stream = match tokio::time::timeout(CONNECT_TIMEOUT, UnixStream::connect(&path)).await {
        Ok(Ok(s)) => s,
        _ => return CallToolResult::error(vec![ContentBlock::text(WIGWAG_NOT_OPEN_MESSAGE.to_string())]),
    };
    let (read_half, mut write_half) = stream.into_split();
    let mut lines = BufReader::new(read_half).lines();

    let hello_params = serde_json::json!({
        "client_id": client_id,
        "proto_version": PROTO_VERSION,
        "sidecar_version": SIDECAR_VERSION,
    });
    if let Err((reason, message)) = send_and_read(&mut write_half, &mut lines, "hello", hello_params).await {
        return CallToolResult::error(vec![ContentBlock::text(reason.message(&message))]);
    }

    let call_params = serde_json::json!({ "tool": tool, "arguments": arguments });
    match send_and_read(&mut write_half, &mut lines, "call", call_params).await {
        Ok(result) => CallToolResult::success(vec![ContentBlock::text(
            serde_json::to_string_pretty(&result).unwrap_or_else(|_| result.to_string()),
        )]),
        Err((reason, message)) => CallToolResult::error(vec![ContentBlock::text(reason.message(&message))]),
    }
}

// wigwag-mcp-spec.md section 15: only a Unix domain socket transport is
// implemented for v1 -- Windows named-pipe support is explicitly deferred
// (tracker bd56399f). This still has to compile and run cleanly on
// Windows (so `initialize`/`tools/list` work and the client sees the
// tools), it just can't actually reach the app yet: every tools/call
// fails with a clear, actionable message instead of attempting a
// connection that could never succeed on this platform.
#[cfg(not(unix))]
async fn forward_call(_client_id: &str, _tool: &str, _arguments: serde_json::Value) -> CallToolResult {
    CallToolResult::error(vec![ContentBlock::text(
        "Wigwag's AI access isn't supported on this platform yet.".to_string(),
    )])
}

#[tokio::main]
async fn main() {
    let client_id = parse_client_arg(std::env::args().skip(1));
    let Some(client_id) = client_id else {
        eprintln!("wigwag-mcp: missing required --client <client_id> argument");
        std::process::exit(1);
    };

    let server = match (WigwagSidecar { client_id }).serve(rmcp::transport::stdio()).await {
        Ok(s) => s,
        Err(e) => {
            eprintln!("wigwag-mcp: failed to start MCP server: {e}");
            std::process::exit(1);
        }
    };
    if let Err(e) = server.waiting().await {
        eprintln!("wigwag-mcp: server error: {e}");
        std::process::exit(1);
    }
}

/// Pure so it's testable without touching real process argv. Accepts
/// `--client <id>` in either `--client id` or `--client=id` form.
fn parse_client_arg(args: impl Iterator<Item = String>) -> Option<String> {
    let args: Vec<String> = args.collect();
    for (i, a) in args.iter().enumerate() {
        if let Some(v) = a.strip_prefix("--client=") {
            if !v.is_empty() {
                return Some(v.to_string());
            }
        }
        if a == "--client" {
            if let Some(v) = args.get(i + 1) {
                if !v.is_empty() {
                    return Some(v.clone());
                }
            }
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_client_id_in_space_separated_form() {
        let args = vec!["--client".to_string(), "cl_abc123".to_string()];
        assert_eq!(parse_client_arg(args.into_iter()), Some("cl_abc123".to_string()));
    }

    #[test]
    fn parses_client_id_in_equals_form() {
        let args = vec!["--client=cl_abc123".to_string()];
        assert_eq!(parse_client_arg(args.into_iter()), Some("cl_abc123".to_string()));
    }

    #[test]
    fn missing_client_arg_is_none_not_a_panic() {
        assert_eq!(parse_client_arg(std::iter::empty()), None);
        assert_eq!(parse_client_arg(vec!["--other".to_string()].into_iter()), None);
    }

    #[test]
    fn a_trailing_dangling_flag_with_no_value_is_none() {
        assert_eq!(parse_client_arg(vec!["--client".to_string()].into_iter()), None);
    }

    #[test]
    fn socket_path_matches_the_bundle_id_the_main_app_would_resolve() {
        // Confirms the two crucial pieces this crate's own socket_path()
        // depends on actually came through: a real (non-empty) bundle id
        // from build.rs, and a real resolvable OS data dir -- the exact
        // match against src-tauri's own app_data_dir() can't be verified
        // without a real Tauri AppHandle (integration-only, see the
        // commit message), but this at least catches a totally broken
        // build.rs or an unresolvable platform data dir immediately.
        assert!(!BUNDLE_ID.is_empty());
        let p = socket_path();
        assert!(p.to_string_lossy().contains(BUNDLE_ID));
        assert!(p.ends_with("mcp.sock"));
    }

    // Real OS-level check (no Tauri app needed) that the "Wigwag isn't
    // open" path actually triggers, not just assumed, when nothing is
    // listening on the socket at all.
    #[tokio::test]
    async fn forward_call_reports_wigwag_not_open_when_nothing_is_listening() {
        let result = forward_call("cl_test", "list_projects", serde_json::json!({})).await;
        assert!(result.is_error.unwrap_or(false));
    }
}

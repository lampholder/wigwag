// Shared between the wigwag-mcp sidecar binary and the main wigwag app
// (src-tauri). wigwag-mcp-spec.md section 6.2: "This makes it impossible
// for the sidecar's advertised tool list to drift from what the app
// implements." Pure data/logic only -- no I/O, no Tauri, no rmcp -- so it
// stays usable from either binary (and from a plain `cargo test`) without
// pulling in either's own runtime.

use std::collections::HashMap;

use schemars::JsonSchema;
use serde::{Deserialize, Serialize};
use serde_json::Value;

/// Internal socket protocol version (wigwag-mcp-spec.md section 8.1's
/// `proto_version`). Bump this whenever a breaking change is made to the
/// request/response shapes below; `hello` rejects a mismatch instead of
/// guessing at compatibility.
pub const PROTO_VERSION: u32 = 1;

// ---------------------------------------------------------------------
// Socket path (spec section 7)
// ---------------------------------------------------------------------

/// Resolves the Unix socket path for a given app-data directory (the
/// caller supplies this -- Tauri's own `app_data_dir()` on the app side,
/// a matching manual resolution on the sidecar side, since the sidecar
/// has no AppHandle of its own). Pure so both binaries can share and test
/// the exact same truncation/fallback logic rather than risking drift
/// between two hand-written copies.
///
/// macOS's `sun_path` is limited to 104 bytes including the trailing nul
/// -- fitting *this* app's own data dir is overwhelmingly the common
/// case, but a long macOS username/home path can blow past it. When it
/// would, fall back to `$TMPDIR/<short-id>/mcp.sock`, which is always
/// short, rather than letting `bind()` fail opaquely at startup.
pub fn resolve_socket_path(app_data_dir: &std::path::Path, tmp_dir: &std::path::Path, short_id: &str) -> std::path::PathBuf {
    const MAX_SUN_PATH: usize = 104;
    let primary = app_data_dir.join("mcp.sock");
    // +1 for the trailing nul every real sockaddr_un needs, not counted
    // in a Rust path's own byte length.
    if primary.as_os_str().len() + 1 <= MAX_SUN_PATH {
        primary
    } else {
        tmp_dir.join(short_id).join("mcp.sock")
    }
}

// ---------------------------------------------------------------------
// Socket JSON-RPC envelope (spec section 8): newline-delimited JSON-RPC
// 2.0, one request/response per line.
// ---------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcRequest<P> {
    pub jsonrpc: JsonRpcVersion,
    pub id: u64,
    pub method: String,
    pub params: P,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
#[serde(untagged)]
pub enum RpcResponse<R> {
    Success { jsonrpc: JsonRpcVersion, id: u64, result: R },
    Error { jsonrpc: JsonRpcVersion, id: u64, error: RpcError },
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcError {
    pub code: i64,
    pub message: String,
    pub data: Option<RpcErrorData>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RpcErrorData {
    pub reason: ErrorReason,
}

/// Always the literal string "2.0" on the wire -- a real enum (not just a
/// `String` field) so a malformed/future envelope version fails to
/// deserialize loudly instead of being silently accepted.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
pub enum JsonRpcVersion {
    #[serde(rename = "2.0")]
    V2,
}

/// The stable reason strings from spec section 8.2's table -- the main
/// usability fix over the old design's one generic auth error. Each
/// variant's own doc comment is the exact "Meaning" column text.
#[derive(Debug, Clone, Copy, PartialEq, Eq, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum ErrorReason {
    /// No active grant for this client and project.
    NotInScope,
    /// Grant existed but has expired.
    GrantExpired,
    /// Grant lacks the needed scope.
    ScopeInsufficient,
    /// Unknown issue or field ID within an in-scope project.
    NotFound,
    /// Schema or value validation failed.
    InvalidArguments,
    /// Client revoked mid-session.
    ClientRevoked,
    /// Webview did not answer within the timeout, or reloaded or closed
    /// mid-request.
    AppUnresponsive,
    /// `hello`-only: client_id isn't a known AI Client.
    UnknownClient,
    /// `hello`-only: proto_version mismatch between sidecar and app.
    ProtoMismatch,
}

impl ErrorReason {
    /// The example human-readable message from spec section 8.2/8.1,
    /// with the one real parameter (a project name) substituted in where
    /// the spec's own example includes one. The sidecar surfaces this
    /// text directly in the tool result so the model sees *why*, not
    /// just a bare error code (spec section 13).
    pub fn message(self, detail: &str) -> String {
        match self {
            ErrorReason::NotInScope => format!(
                "Project {detail} is not shared with this AI client. Ask the user to share it in Wigwag."
            ),
            ErrorReason::GrantExpired => format!(
                "Access to project {detail} expired. Ask the user to share it again."
            ),
            ErrorReason::ScopeInsufficient => format!(
                "This needs the '{detail}' scope, which the user hasn't granted for this project."
            ),
            ErrorReason::NotFound => format!("No {detail} found."),
            ErrorReason::InvalidArguments => detail.to_string(),
            ErrorReason::ClientRevoked => "This AI client has been revoked in Wigwag.".to_string(),
            ErrorReason::AppUnresponsive => {
                "Wigwag didn't respond. It may be busy or was just closed. Try again.".to_string()
            }
            ErrorReason::UnknownClient | ErrorReason::ProtoMismatch => detail.to_string(),
        }
    }
}

// ---------------------------------------------------------------------
// `hello` (spec section 8.1)
// ---------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HelloParams {
    pub client_id: String,
    pub proto_version: u32,
    pub sidecar_version: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HelloResult {
    pub proto_version: u32,
    pub app_version: String,
    pub client_name: String,
}

// ---------------------------------------------------------------------
// `call` (spec section 8.2)
// ---------------------------------------------------------------------

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct CallParams {
    pub tool: String,
    pub arguments: Value,
}

// ---------------------------------------------------------------------
// Tool definitions (spec section 9) -- the sidecar serves `tools/list`
// from this list alone, with no socket round trip, so it answers even
// while the app is closed (spec section 6.1's whole rationale).
// ---------------------------------------------------------------------

pub struct ToolInfo {
    pub name: &'static str,
    pub description: &'static str,
    /// Scope a grant must include for this tool to even be attempted --
    /// `None` for `read`, which every grant always includes (spec
    /// section 5's scope table) -- checked by the app during `call`
    /// authorization (section 10), not by the sidecar.
    pub required_scope: Option<&'static str>,
    pub input_schema: fn() -> Value,
}

fn schema_of<T: JsonSchema>() -> Value {
    serde_json::to_value(schemars::schema_for!(T)).unwrap_or(Value::Null)
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct NoArgs {}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct GetFieldsParams {
    pub project_id: String,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct ListIssuesParams {
    pub project_id: String,
    /// Maps a field label or ID to a value or array of values -- matched
    /// against option labels/IDs for select fields, exact match otherwise.
    #[serde(default)]
    pub filters: Option<HashMap<String, Value>>,
    #[serde(default)]
    pub include_comments: Option<bool>,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct GetIssueParams {
    pub project_id: String,
    pub issue_id: String,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct AddCommentParams {
    pub project_id: String,
    pub issue_id: String,
    pub text: String,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct CreateIssueParams {
    pub project_id: String,
    pub title: String,
    #[serde(default)]
    pub href: Option<String>,
    /// Maps a field label or ID to a value.
    #[serde(default)]
    pub fields: Option<HashMap<String, Value>>,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct EditFieldParams {
    pub project_id: String,
    pub issue_id: String,
    /// A field label or ID.
    pub field: String,
    /// `null` clears the field. For a select field, a label or option ID.
    pub value: Value,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct DeleteIssueParams {
    pub project_id: String,
    pub issue_id: String,
}

#[derive(Debug, Clone, Deserialize, JsonSchema)]
pub struct EditSchemaParams {
    pub project_id: String,
    /// "add_field" or "add_option".
    pub operation: String,
    /// add_field: the new field's label. add_option: the new option's label.
    #[serde(default)]
    pub label: Option<String>,
    /// add_field only: one of text, issue, date, select, multiselect.
    #[serde(default)]
    pub r#type: Option<String>,
    /// add_field only, for select/multiselect: initial option labels.
    #[serde(default)]
    pub options: Option<Vec<String>>,
    /// add_option only: the target field, by label or ID.
    #[serde(default)]
    pub field: Option<String>,
    /// add_option only, optional.
    #[serde(default)]
    pub color: Option<String>,
}

/// The fixed tool list (spec section 9: "must not change based on
/// grants. Projects are a parameter."). Order here is also the order
/// `tools/list` advertises them in.
pub fn tool_list() -> Vec<ToolInfo> {
    vec![
        ToolInfo {
            name: "list_projects",
            description: "List the Wigwag projects this AI client can currently access, with their granted scopes and grant expiry.",
            required_scope: None,
            input_schema: schema_of::<NoArgs>,
        },
        ToolInfo {
            name: "get_fields",
            description: "Return the field definitions and select/multiselect options for a Wigwag project.",
            required_scope: None,
            input_schema: schema_of::<GetFieldsParams>,
        },
        ToolInfo {
            name: "list_issues",
            description: "List issues in a Wigwag project, optionally filtered by field value and optionally including comments.",
            required_scope: None,
            input_schema: schema_of::<ListIssuesParams>,
        },
        ToolInfo {
            name: "get_issue",
            description: "Get one Wigwag issue in full: all field values and all comments.",
            required_scope: None,
            input_schema: schema_of::<GetIssueParams>,
        },
        ToolInfo {
            name: "add_comment",
            description: "Add a comment to a Wigwag issue.",
            required_scope: Some("comment"),
            input_schema: schema_of::<AddCommentParams>,
        },
        ToolInfo {
            name: "create_issue",
            description: "Create a new Wigwag issue.",
            required_scope: Some("edit"),
            input_schema: schema_of::<CreateIssueParams>,
        },
        ToolInfo {
            name: "edit_field",
            description: "Set one field on a Wigwag issue.",
            required_scope: Some("edit"),
            input_schema: schema_of::<EditFieldParams>,
        },
        ToolInfo {
            name: "delete_issue",
            description: "Delete a Wigwag issue.",
            required_scope: Some("delete"),
            input_schema: schema_of::<DeleteIssueParams>,
        },
        ToolInfo {
            name: "edit_schema",
            description: "Add a new field, or add a new option to an existing select/multiselect field, in a Wigwag project.",
            required_scope: Some("schema"),
            input_schema: schema_of::<EditSchemaParams>,
        },
    ]
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn socket_path_uses_the_app_data_dir_when_it_comfortably_fits() {
        let p = resolve_socket_path(
            std::path::Path::new("/Users/tom/Library/Application Support/com.wigwag.app"),
            std::path::Path::new("/tmp"),
            "abc123",
        );
        assert_eq!(
            p,
            std::path::Path::new("/Users/tom/Library/Application Support/com.wigwag.app/mcp.sock")
        );
    }

    #[test]
    fn socket_path_falls_back_to_tmp_dir_when_the_app_data_dir_path_is_too_long_for_sun_path() {
        let long_home = "/Users/a-user-with-a-genuinely-very-long-account-name-that-pushes-this-over-the-sun-path-limit";
        let p = resolve_socket_path(
            std::path::Path::new(long_home).join("Library/Application Support/com.wigwag.app").as_path(),
            std::path::Path::new("/tmp"),
            "abc123",
        );
        assert_eq!(p, std::path::Path::new("/tmp/abc123/mcp.sock"));
    }

    #[test]
    fn tool_list_names_match_the_spec_exactly_and_only_write_tools_carry_a_required_scope() {
        let names: Vec<&str> = tool_list().iter().map(|t| t.name).collect();
        assert_eq!(
            names,
            vec![
                "list_projects", "get_fields", "list_issues", "get_issue", "add_comment",
                "create_issue", "edit_field", "delete_issue", "edit_schema"
            ]
        );
        let scoped: Vec<(&str, Option<&str>)> = tool_list().iter().map(|t| (t.name, t.required_scope)).collect();
        assert_eq!(scoped[4], ("add_comment", Some("comment")));
        assert_eq!(scoped[5], ("create_issue", Some("edit")));
        assert_eq!(scoped[6], ("edit_field", Some("edit")));
        assert_eq!(scoped[7], ("delete_issue", Some("delete")));
        assert_eq!(scoped[8], ("edit_schema", Some("schema")));
        assert!(scoped[0..4].iter().all(|(_, s)| s.is_none()));
    }

    #[test]
    fn every_tool_input_schema_builds_without_panicking_and_is_a_json_object() {
        for t in tool_list() {
            let schema = (t.input_schema)();
            assert!(schema.is_object(), "{} schema should be a JSON object", t.name);
        }
    }

    #[test]
    fn error_reason_round_trips_through_json_as_snake_case() {
        let v = serde_json::to_value(ErrorReason::ScopeInsufficient).unwrap();
        assert_eq!(v, serde_json::json!("scope_insufficient"));
        let back: ErrorReason = serde_json::from_value(v).unwrap();
        assert_eq!(back, ErrorReason::ScopeInsufficient);
    }

    #[test]
    fn rpc_response_success_and_error_both_round_trip() {
        let ok: RpcResponse<HelloResult> = RpcResponse::Success {
            jsonrpc: JsonRpcVersion::V2,
            id: 1,
            result: HelloResult { proto_version: PROTO_VERSION, app_version: "0.1.0".into(), client_name: "Claude desktop".into() },
        };
        let s = serde_json::to_string(&ok).unwrap();
        assert!(s.contains("\"client_name\":\"Claude desktop\""));

        let err: RpcResponse<HelloResult> = RpcResponse::Error {
            jsonrpc: JsonRpcVersion::V2,
            id: 1,
            error: RpcError { code: -32000, message: "nope".into(), data: Some(RpcErrorData { reason: ErrorReason::UnknownClient }) },
        };
        let s = serde_json::to_string(&err).unwrap();
        assert!(s.contains("unknown_client"));
    }
}

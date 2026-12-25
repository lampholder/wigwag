// Connected Sources (Phase 1): custom, user-defined external-system
// connectors (name + credential + regex patterns + a pasted JS macro).
// Two things a plain webview can't do on its own, which is the entire
// reason this needs Rust at all:
//
// 1. Arbitrary-domain HTTP with no CORS restriction. tauri-plugin-http's
//    own allow-scope is static, declared once in capabilities.json at
//    build time, with no runtime-extension API (confirmed by reading its
//    own source) -- that doesn't work for "a user adds a connector
//    pointing at a domain nobody could have predicted at build time". A
//    plain #[tauri::command]'s only ACL is "can the frontend call this at
//    all", not "which URLs can it hit" -- reqwest here has no scope
//    restriction of its own.
// 2. Real OS-native credential storage (macOS Keychain / Windows
//    Credential Manager / Linux Secret Service), via the `keyring` crate.
//    Each credential is stored with the one origin it may be sent to, and
//    GitHub, GitLab and Jira credentials never go back to the page: Rust
//    attaches them to requests itself (FetchAuth).

use std::collections::HashMap;

use base64::Engine;
use keyring::Entry;
use serde::{Deserialize, Serialize};

const KEYRING_SERVICE: &str = "wigwag-connected-sources";

#[derive(Serialize)]
pub struct FetchResponse {
    status: u16,
    headers: HashMap<String, String>,
    body: String,
}

// One Client for the app's whole lifetime, held in Tauri-managed state and
// handed to main.rs's Builder via .manage() -- reqwest::Client owns the
// connection pool, DNS cache, and TLS session state, and is cheap to
// clone (internally Arc'd) specifically so callers share one instead of
// building a fresh one per request. connected_source_fetch used to call
// reqwest::Client::new() on every single invocation, throwing all of that
// away each time -- every paste/refresh/macro-test paid a full TCP+TLS
// handshake from scratch instead of reusing a warm connection. Tom's own
// report ("why is the custom connector flow so slow") traced to exactly
// this.
pub struct ConnectedSourcesHttp {
    client: reqwest::Client,
}

impl Default for ConnectedSourcesHttp {
    fn default() -> Self {
        Self {
            client: reqwest::Client::new(),
        }
    }
}

// A credential the page asks Rust to attach, by connector id, instead of
// ever holding it: the page never sees a GitHub, GitLab or Jira token.
//   scheme "bearer": Authorization: Bearer <secret>
//   scheme "basic":  Authorization: Basic base64(<username>:<secret>)
//   scheme "header": <header>: <secret>   (e.g. GitLab's PRIVATE-TOKEN)
// It is attached only when the request's origin is the one the credential
// was saved for, so a page can't send it anywhere else. No credential
// saved: the request goes unauthenticated (GitHub and GitLab allow that
// for public data).
#[derive(Deserialize)]
pub struct FetchAuth {
    connector_id: String,
    scheme: String,
    header: Option<String>,
    username: Option<String>,
}

// Deliberately no scoping on the URL itself -- see the module comment
// above (custom connectors reach hosts nobody could list at build time).
// What is scoped is the credential: see FetchAuth.
#[tauri::command]
pub async fn connected_source_fetch(
    state: tauri::State<'_, ConnectedSourcesHttp>,
    url: String,
    method: Option<String>,
    headers: Option<HashMap<String, String>>,
    body: Option<String>,
    auth: Option<FetchAuth>,
) -> Result<FetchResponse, String> {
    let client = &state.client;
    let method = method.unwrap_or_else(|| "GET".to_string());
    let verb = reqwest::Method::from_bytes(method.as_bytes()).map_err(|e| e.to_string())?;
    let mut req = client.request(verb, &url);

    if let Some(hdrs) = headers {
        for (k, v) in hdrs {
            req = req.header(k, v);
        }
    }
    if let Some(auth) = auth {
        if let Some(record) = load_credential(&auth.connector_id)? {
            let target = origin_of(&url).ok_or("Not a valid URL")?;
            match record.origin.as_deref() {
                Some(o) if o == target => {}
                _ => return Err(format!("This connector's credential is only sent to {}", record.origin.as_deref().unwrap_or("the address it was saved for (re-enter it in Settings)"))),
            }
            let (name, value) = match auth.scheme.as_str() {
                "bearer" => ("Authorization".to_string(), format!("Bearer {}", record.secret)),
                "basic" => {
                    let user = auth.username.unwrap_or_default();
                    ("Authorization".to_string(), format!("Basic {}", base64::engine::general_purpose::STANDARD.encode(format!("{}:{}", user, record.secret))))
                }
                "header" => (auth.header.ok_or("A header name is needed")?, record.secret.clone()),
                other => return Err(format!("Unknown credential scheme {}", other)),
            };
            req = req.header(name, value);
        }
    }
    if let Some(b) = body {
        req = req.body(b);
    }

    let resp = req.send().await.map_err(|e| e.to_string())?;
    let status = resp.status().as_u16();
    let mut out_headers = HashMap::new();
    for (name, value) in resp.headers().iter() {
        if let Ok(v) = value.to_str() {
            out_headers.insert(name.as_str().to_string(), v.to_string());
        }
    }
    let body_text = resp.text().await.map_err(|e| e.to_string())?;

    Ok(FetchResponse {
        status,
        headers: out_headers,
        body: body_text,
    })
}

// Account name is the connector's stable internal id (e.g. "conn_7f3a1c"),
// never its mutable, user-editable name/key -- so renaming a connector
// never orphans its stored credential.
fn credential_entry(connector_id: &str) -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, connector_id).map_err(|e| e.to_string())
}

// What the keychain holds for a connector: the secret, the one origin it
// may be sent to, and whether the page may read it back. Only a custom
// connector's macro (which builds its own headers, inside its sandbox) and
// Salesforce's SOAP login need the secret itself; GitHub, GitLab and Jira
// credentials are never readable, only attached (FetchAuth).
#[derive(Serialize, Deserialize)]
struct CredentialRecord {
    v: u8,
    secret: String,
    origin: Option<String>,
    readable: bool,
}

// scheme://host[:port], lowercased, for an http(s) URL; None otherwise.
fn origin_of(url: &str) -> Option<String> {
    let u = reqwest::Url::parse(url).ok()?;
    if u.scheme() != "https" && u.scheme() != "http" {
        return None;
    }
    Some(u.origin().ascii_serialization())
}

// A value saved before records existed (a bare secret) has no origin and
// isn't readable: it can't be attached anywhere until it's re-entered.
fn load_credential(connector_id: &str) -> Result<Option<CredentialRecord>, String> {
    match credential_entry(connector_id)?.get_password() {
        Ok(raw) => Ok(Some(serde_json::from_str::<CredentialRecord>(&raw).unwrap_or(CredentialRecord {
            v: 0,
            secret: raw,
            origin: None,
            readable: false,
        }))),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

// origin: the address the credential may be sent to (any URL on it; only
// its origin is kept). Empty is allowed only for a readable credential (a
// custom connector with no root URL).
#[tauri::command]
pub fn connected_source_set_credential(connector_id: String, value: String, origin: String, readable: bool) -> Result<(), String> {
    let origin = if origin.trim().is_empty() {
        if !readable {
            return Err("A credential that is only attached needs the address it's for".into());
        }
        None
    } else {
        Some(origin_of(origin.trim()).ok_or("Not a valid http(s) address")?)
    };
    let record = CredentialRecord { v: 1, secret: value, origin, readable };
    credential_entry(&connector_id)?
        .set_password(&serde_json::to_string(&record).map_err(|e| e.to_string())?)
        .map_err(|e| e.to_string())
}

// Only a readable credential comes back (a macro's or Salesforce's).
#[tauri::command]
pub fn connected_source_get_credential(connector_id: String) -> Result<Option<String>, String> {
    Ok(load_credential(&connector_id)?.filter(|r| r.readable).map(|r| r.secret))
}

#[tauri::command]
pub fn connected_source_delete_credential(connector_id: String) -> Result<(), String> {
    match credential_entry(&connector_id)?.delete_credential() {
        Ok(()) => Ok(()),
        Err(keyring::Error::NoEntry) => Ok(()), // already gone -- not an error for a "remove this connector" action
        Err(e) => Err(e.to_string()),
    }
}

// Desktop Matrix client (tracker 97107a86; sign-in fe12afec, verification
// a169b5b3, key backup 4c273844, identity settings 3df2d29b).
//
// Wigwag becomes a Matrix client here, in Rust, on the official
// matrix-rust-sdk (the `matrix-sdk` crate): sign-in, sync and end-to-end
// encryption all happen in this process. Access tokens, refresh tokens and
// encryption keys never reach the page -- the page calls the commands
// below and receives `matrix://event` events.
//
// One client per Wigwag identity, so two identities never share a Matrix
// session even if they use the same Matrix account (handoff open question
// 4). Each has its own SQLite state and crypto store under the app data
// folder, encrypted with a random passphrase kept in the OS keychain; the
// session (tokens) is kept in the keychain too, under its own service name
// that no other command reads.
//
// Rooms: the page's existing Matrix code (wigwag-core.js) talks the
// Matrix client-server API through a `fetchImpl`. On desktop that fetch is
// `matrix_cs_request`: `/messages` is answered by the SDK (so events in
// encrypted rooms come back decrypted), `/send` goes through the SDK (so
// it's encrypted when the room is), and anything else is passed through
// to this session's own homeserver, with the token attached here. The
// room format is unchanged, so desktop and the Element widget read and
// write the same projects.

use std::{
    collections::HashMap,
    path::PathBuf,
    sync::{Arc, Mutex as StdMutex},
    time::Duration,
};

use base64::{engine::general_purpose::STANDARD as B64, Engine};
use futures_util::StreamExt;
use keyring::Entry;
use matrix_sdk::{
    authentication::{
        matrix::MatrixSession,
        oauth::{
            registration::{ApplicationType, ClientMetadata, Localized, OAuthGrantType},
            OAuthSession,
        },
    },
    config::SyncSettings,
    encryption::{
        recovery::RecoveryState,
        verification::{SasState, SasVerification, Verification, VerificationRequest, VerificationRequestState},
        VerificationState,
    },
    room::MessagesOptions,
    ruma::{
        api::client::{filter::RoomEventFilter, session::get_login_types::v3::LoginType},
        events::key::verification::request::ToDeviceKeyVerificationRequestEvent,
        serde::Raw,
        uint, OwnedRoomId, RoomId, TransactionId, UInt,
    },
    utils::{local_server::{LocalServerBuilder, LocalServerShutdownHandle}, UrlOrQuery},
    AuthSession, Client, RoomMemberships,
};
use serde::{Deserialize, Serialize};
use serde_json::{json, Value};
use tauri::{AppHandle, Emitter, Manager, State};
use tauri_plugin_opener::OpenerExt;
use url::Url;

const KEYRING_SERVICE: &str = "wigwag-matrix";
const EVENT: &str = "matrix://event";
// How long browser-based sign-in waits for the redirect back.
const BROWSER_SIGN_IN_TIMEOUT: Duration = Duration::from_secs(600);

// ---------------------------------------------------------------------
// State
// ---------------------------------------------------------------------

struct Identity {
    client: Client,
    sync_task: StdMutex<Option<tokio::task::JoinHandle<()>>>,
    // The one verification in progress for this identity, if any.
    verification: StdMutex<Option<VerificationRequest>>,
    sas: StdMutex<Option<SasVerification>>,
}

#[derive(Default)]
pub struct MatrixState {
    identities: tokio::sync::Mutex<HashMap<String, Arc<Identity>>>,
    // Browser sign-ins waiting for their redirect, so Cancel can stop them.
    pending_sign_in: StdMutex<HashMap<String, LocalServerShutdownHandle>>,
}

#[derive(Serialize, Deserialize)]
#[serde(tag = "kind")]
enum StoredSession {
    #[serde(rename = "matrix")]
    Matrix { homeserver: String, session: MatrixSession },
    #[serde(rename = "oauth")]
    OAuth { homeserver: String, session: OAuthSession },
}

fn err<E: std::fmt::Display>(e: E) -> String {
    e.to_string()
}

// ---------------------------------------------------------------------
// Keychain and store paths
// ---------------------------------------------------------------------

fn keychain(identity_id: &str, what: &str) -> Result<Entry, String> {
    Entry::new(KEYRING_SERVICE, &format!("{}:{}", identity_id, what)).map_err(err)
}

fn keychain_get(identity_id: &str, what: &str) -> Result<Option<String>, String> {
    match keychain(identity_id, what)?.get_password() {
        Ok(v) => Ok(Some(v)),
        Err(keyring::Error::NoEntry) => Ok(None),
        Err(e) => Err(e.to_string()),
    }
}

fn keychain_set(identity_id: &str, what: &str, value: &str) -> Result<(), String> {
    keychain(identity_id, what)?.set_password(value).map_err(err)
}

fn keychain_delete(identity_id: &str, what: &str) {
    if let Ok(entry) = keychain(identity_id, what) {
        let _ = entry.delete_credential();
    }
}

// Identity ids are app-generated, but they still name a folder: keep only
// characters that are safe in a path on every platform.
fn safe_dir_name(identity_id: &str) -> String {
    let cleaned: String = identity_id.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-' || *c == '_').collect();
    if cleaned.is_empty() || cleaned.len() != identity_id.len() {
        identity_id.bytes().map(|b| format!("{:02x}", b)).collect()
    } else {
        cleaned
    }
}

fn store_dir(app: &AppHandle, identity_id: &str) -> Result<PathBuf, String> {
    Ok(app.path().app_data_dir().map_err(err)?.join("matrix").join(safe_dir_name(identity_id)))
}

fn store_passphrase(identity_id: &str) -> Result<String, String> {
    if let Some(p) = keychain_get(identity_id, "store")? {
        return Ok(p);
    }
    let mut bytes = [0u8; 32];
    getrandom::fill(&mut bytes).map_err(err)?;
    let p = B64.encode(bytes);
    keychain_set(identity_id, "store", &p)?;
    Ok(p)
}

fn device_display_name() -> String {
    let host = computer_name().unwrap_or_default();
    if host.is_empty() { "Wigwag".into() } else { format!("Wigwag on {}", host) }
}

fn computer_name() -> Option<String> {
    #[cfg(target_os = "macos")]
    let out = std::process::Command::new("scutil").args(["--get", "ComputerName"]).output().ok();
    #[cfg(not(target_os = "macos"))]
    let out = std::process::Command::new("hostname").output().ok();
    if let Some(o) = out {
        let s = String::from_utf8_lossy(&o.stdout).trim().to_string();
        if !s.is_empty() {
            return Some(s);
        }
    }
    std::env::var("COMPUTERNAME").ok().or_else(|| std::env::var("HOSTNAME").ok())
}

// ---------------------------------------------------------------------
// Server discovery
// ---------------------------------------------------------------------

// "tom@element.io" -> "element.io"; "@tom:element.io" -> "element.io";
// a URL or bare server name is used as it is.
pub fn server_from_input(input: &str) -> String {
    let s = input.trim();
    if s.starts_with("http://") || s.starts_with("https://") {
        return s.to_string();
    }
    if let Some(rest) = s.strip_prefix('@') {
        if let Some((_, server)) = rest.split_once(':') {
            return server.to_string();
        }
    }
    if let Some((_, domain)) = s.rsplit_once('@') {
        return domain.to_string();
    }
    s.to_string()
}

async fn new_client(app: &AppHandle, identity_id: &str, server: &str) -> Result<Client, String> {
    let dir = store_dir(app, identity_id)?;
    std::fs::create_dir_all(&dir).map_err(err)?;
    let pass = store_passphrase(identity_id)?;
    Client::builder()
        .server_name_or_homeserver_url(server)
        .sqlite_store(&dir, Some(&pass))
        .handle_refresh_tokens()
        .build()
        .await
        .map_err(err)
}

#[tauri::command]
pub async fn matrix_discover(server: String) -> Result<Value, String> {
    let target = server_from_input(&server);
    let client = Client::builder().server_name_or_homeserver_url(&target).build().await.map_err(err)?;
    let oauth = client.oauth().server_metadata().await.is_ok();
    let (mut password, mut sso) = (false, false);
    if let Ok(types) = client.matrix_auth().get_login_types().await {
        for flow in types.flows {
            match flow {
                LoginType::Password(_) => password = true,
                LoginType::Sso(_) => sso = true,
                _ => {}
            }
        }
    }
    Ok(json!({
        "server": target,
        "homeserver": client.homeserver().to_string(),
        "browser": oauth || sso,
        "oauth": oauth,
        "password": password,
        "deviceName": device_display_name(),
    }))
}

// ---------------------------------------------------------------------
// Sessions
// ---------------------------------------------------------------------

fn save_session(identity_id: &str, client: &Client) -> Result<(), String> {
    let homeserver = client.homeserver().to_string();
    let stored = match client.session() {
        Some(AuthSession::Matrix(session)) => StoredSession::Matrix { homeserver, session },
        Some(AuthSession::OAuth(session)) => StoredSession::OAuth { homeserver, session: *session },
        _ => return Err("not signed in".into()),
    };
    keychain_set(identity_id, "session", &serde_json::to_string(&stored).map_err(err)?)
}

async fn activate(app: &AppHandle, state: &MatrixState, identity_id: &str, client: Client) -> Result<Arc<Identity>, String> {
    save_session(identity_id, &client)?;
    let identity = Arc::new(Identity {
        client: client.clone(),
        sync_task: StdMutex::new(None),
        verification: StdMutex::new(None),
        sas: StdMutex::new(None),
    });

    // Refreshed tokens (OAuth) must be saved, or the next launch signs out.
    {
        let mut changes = client.subscribe_to_session_changes();
        let (c, id) = (client.clone(), identity_id.to_string());
        let app2 = app.clone();
        tokio::spawn(async move {
            while let Ok(change) = changes.recv().await {
                match change {
                    matrix_sdk::SessionChange::TokensRefreshed => { let _ = save_session(&id, &c); }
                    matrix_sdk::SessionChange::UnknownToken { .. } => {
                        let _ = app2.emit(EVENT, json!({ "identityId": id, "type": "signed-out", "reason": "The server ended this session." }));
                    }
                }
            }
        });
    }

    // A verification another of the user's devices starts (they pressed
    // "Verify" in Element) shows up in Wigwag too.
    {
        let (app2, id) = (app.clone(), identity_id.to_string());
        let ident = Arc::downgrade(&identity);
        client.add_event_handler(move |ev: ToDeviceKeyVerificationRequestEvent, c: Client| {
            let (app3, id2, ident2) = (app2.clone(), id.clone(), ident.clone());
            async move {
                let Some(request) = c.encryption().get_verification_request(&ev.sender, &ev.content.transaction_id).await else { return };
                if !request.is_self_verification() { return; }
                if let Some(ident) = ident2.upgrade() {
                    *ident.verification.lock().unwrap() = Some(request.clone());
                }
                let _ = app3.emit(EVENT, json!({ "identityId": id2, "type": "verification", "state": "incoming", "flowId": request.flow_id() }));
            }
        });
    }

    // Background sync: room keys, to-device messages and room state all
    // arrive this way. Restarted with backoff if it stops.
    let (c, app2, id) = (client.clone(), app.clone(), identity_id.to_string());
    let task = tokio::spawn(async move {
        let mut wait = 2u64;
        loop {
            let _ = app2.emit(EVENT, json!({ "identityId": id, "type": "sync", "state": "running" }));
            match c.sync(SyncSettings::default().timeout(Duration::from_secs(30))).await {
                Ok(()) => break,
                Err(e) => {
                    let _ = app2.emit(EVENT, json!({ "identityId": id, "type": "sync", "state": "error", "message": e.to_string() }));
                    tokio::time::sleep(Duration::from_secs(wait)).await;
                    wait = (wait * 2).min(60);
                }
            }
        }
    });
    *identity.sync_task.lock().unwrap() = Some(task);

    state.identities.lock().await.insert(identity_id.to_string(), identity.clone());
    let _ = app.emit(EVENT, json!({ "identityId": identity_id, "type": "status" }));
    Ok(identity)
}

// The identity's client, restoring the saved session on first use after
// a launch. None if this identity isn't signed in to Matrix.
async fn identity_for(app: &AppHandle, state: &MatrixState, identity_id: &str) -> Result<Option<Arc<Identity>>, String> {
    if let Some(i) = state.identities.lock().await.get(identity_id) {
        return Ok(Some(i.clone()));
    }
    let Some(saved) = keychain_get(identity_id, "session")? else { return Ok(None) };
    let stored: StoredSession = serde_json::from_str(&saved).map_err(err)?;
    let (homeserver, session): (String, AuthSession) = match stored {
        StoredSession::Matrix { homeserver, session } => (homeserver, AuthSession::Matrix(session)),
        StoredSession::OAuth { homeserver, session } => (homeserver, AuthSession::OAuth(Box::new(session))),
    };
    let client = new_client(app, identity_id, &homeserver).await?;
    client.restore_session(session).await.map_err(err)?;
    Ok(Some(activate(app, state, identity_id, client).await?))
}

async fn require(app: &AppHandle, state: &MatrixState, identity_id: &str) -> Result<Arc<Identity>, String> {
    identity_for(app, state, identity_id).await?.ok_or_else(|| "This identity isn't signed in to Matrix.".to_string())
}

// A fresh sign-in starts from an empty store: anything left from an
// earlier session belongs to a different device.
async fn fresh_client(app: &AppHandle, state: &MatrixState, identity_id: &str, server: &str) -> Result<Client, String> {
    if state.identities.lock().await.contains_key(identity_id) {
        return Err("This identity is already signed in to Matrix. Sign out first.".into());
    }
    let dir = store_dir(app, identity_id)?;
    let _ = std::fs::remove_dir_all(&dir);
    keychain_delete(identity_id, "store");
    keychain_delete(identity_id, "session");
    new_client(app, identity_id, server).await
}

#[tauri::command]
pub async fn matrix_sign_in_password(
    app: AppHandle,
    state: State<'_, MatrixState>,
    identity_id: String,
    server: String,
    username: String,
    password: String,
) -> Result<Value, String> {
    let client = fresh_client(&app, &state, &identity_id, &server_from_input(&server)).await?;
    client
        .matrix_auth()
        .login_username(username.trim(), &password)
        .initial_device_display_name(&device_display_name())
        .request_refresh_token()
        .send()
        .await
        .map_err(err)?;
    activate(&app, &state, &identity_id, client).await?;
    matrix_status(app, state, identity_id).await
}

// Browser-based sign-in: OAuth 2.0 where the server supports it (the
// current Matrix sign-in, required by matrix.org), the older SSO redirect
// otherwise. Either way the system browser opens and the redirect comes
// back to a one-off server on 127.0.0.1.
#[tauri::command]
pub async fn matrix_sign_in_browser(
    app: AppHandle,
    state: State<'_, MatrixState>,
    identity_id: String,
    server: String,
) -> Result<Value, String> {
    let client = fresh_client(&app, &state, &identity_id, &server_from_input(&server)).await?;
    let name = device_display_name();
    if client.oauth().server_metadata().await.is_ok() {
        let (redirect_uri, handle) = LocalServerBuilder::new().spawn().await.map_err(err)?;
        state.pending_sign_in.lock().unwrap().insert(identity_id.clone(), handle.shutdown_handle());
        let mut metadata = ClientMetadata::new(
            ApplicationType::Native,
            vec![OAuthGrantType::AuthorizationCode { redirect_uris: vec![redirect_uri.clone()] }],
            Localized::new(Url::parse("https://github.com/lampholder/wigwag").map_err(err)?, []),
        );
        metadata.client_name = Some(Localized::new("Wigwag".to_string(), []));
        let raw = Raw::new(&metadata).map_err(err)?;
        let auth = client.oauth().login(redirect_uri, None, Some(raw.into()), None).build().await.map_err(err)?;
        app.opener().open_url(auth.url.to_string(), None::<&str>).map_err(err)?;
        let _ = app.emit(EVENT, json!({ "identityId": identity_id, "type": "sign-in", "state": "waiting-for-browser" }));
        let query = tokio::time::timeout(BROWSER_SIGN_IN_TIMEOUT, handle).await;
        state.pending_sign_in.lock().unwrap().remove(&identity_id);
        let query = match query {
            Ok(Some(q)) => q,
            _ => {
                client.oauth().abort_login(&auth.state).await;
                return Err("Sign-in was cancelled or timed out.".into());
            }
        };
        client.oauth().finish_login(UrlOrQuery::Query(query.0)).await.map_err(err)?;
        if let Some(device_id) = client.device_id() {
            let _ = client.rename_device(device_id, &name).await;
        }
    } else {
        let app2 = app.clone();
        let id2 = identity_id.clone();
        client
            .matrix_auth()
            .login_sso(move |url| {
                let (app3, id3) = (app2.clone(), id2.clone());
                async move {
                    app3.opener().open_url(url, None::<&str>).map_err(|e| matrix_sdk::Error::UnknownError(Box::new(e)))?;
                    let _ = app3.emit(EVENT, json!({ "identityId": id3, "type": "sign-in", "state": "waiting-for-browser" }));
                    Ok(())
                }
            })
            .initial_device_display_name(&name)
            .request_refresh_token()
            .send()
            .await
            .map_err(err)?;
    }
    activate(&app, &state, &identity_id, client).await?;
    matrix_status(app, state, identity_id).await
}

#[tauri::command]
pub fn matrix_sign_in_cancel(state: State<'_, MatrixState>, identity_id: String) {
    if let Some(handle) = state.pending_sign_in.lock().unwrap().remove(&identity_id) {
        handle.shutdown();
    }
}

// Signs out THIS session only (other devices are untouched), then erases
// its local store and keychain entries.
#[tauri::command]
pub async fn matrix_sign_out(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<(), String> {
    if let Some(identity) = identity_for(&app, &state, &identity_id).await? {
        if let Some(task) = identity.sync_task.lock().unwrap().take() {
            task.abort();
        }
        let _ = identity.client.logout().await;
    }
    state.identities.lock().await.remove(&identity_id);
    keychain_delete(&identity_id, "session");
    keychain_delete(&identity_id, "store");
    let _ = std::fs::remove_dir_all(store_dir(&app, &identity_id)?);
    let _ = app.emit(EVENT, json!({ "identityId": identity_id, "type": "status" }));
    Ok(())
}

#[tauri::command]
pub async fn matrix_status(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<Value, String> {
    let Some(identity) = identity_for(&app, &state, &identity_id).await? else {
        return Ok(json!({ "signedIn": false }));
    };
    let c = &identity.client;
    let enc = c.encryption();
    let verified = matches!(enc.verification_state().get(), VerificationState::Verified);
    let recovery = match enc.recovery().state() {
        RecoveryState::Enabled => "enabled",
        RecoveryState::Disabled => "disabled",
        RecoveryState::Incomplete => "incomplete",
        RecoveryState::Unknown => "unknown",
    };
    let backup_enabled = enc.backups().are_enabled().await;
    let backup_exists = enc.backups().fetch_exists_on_server().await.unwrap_or(false);
    let has_other_devices = enc.has_devices_to_verify_against().await.unwrap_or(false);
    let device_name = match c.device_id() {
        Some(d) => c.encryption().get_own_device().await.ok().flatten().and_then(|dev| dev.display_name().map(str::to_string)).unwrap_or_else(|| d.to_string()),
        None => String::new(),
    };
    Ok(json!({
        "signedIn": true,
        "userId": c.user_id().map(|u| u.to_string()),
        "deviceId": c.device_id().map(|d| d.to_string()),
        "deviceName": device_name,
        "homeserver": c.homeserver().to_string(),
        "verified": verified,
        "recovery": recovery,
        "backupEnabled": backup_enabled,
        "backupExists": backup_exists,
        "hasOtherDevices": has_other_devices,
    }))
}

// ---------------------------------------------------------------------
// Verification and recovery
// ---------------------------------------------------------------------

fn emit_verification(app: &AppHandle, identity_id: &str, payload: Value) {
    let mut v = json!({ "identityId": identity_id, "type": "verification" });
    if let (Some(obj), Some(extra)) = (v.as_object_mut(), payload.as_object()) {
        for (k, val) in extra {
            obj.insert(k.clone(), val.clone());
        }
    }
    let _ = app.emit(EVENT, v);
}

// Follows a request through to emoji comparison, telling the page each
// step. The emoji (symbols and names) come straight from the SDK, which
// uses the specification's table.
fn watch_request(app: AppHandle, identity: Arc<Identity>, identity_id: String, request: VerificationRequest) {
    tokio::spawn(async move {
        let mut changes = request.changes();
        let mut state = Some(request.state());
        loop {
            let Some(s) = state.take() else {
                match changes.next().await {
                    Some(s) => { state = Some(s); continue; }
                    None => break,
                }
            };
            match s {
                VerificationRequestState::Ready { .. } => {
                    emit_verification(&app, &identity_id, json!({ "state": "ready" }));
                    if request.we_started() {
                        if let Ok(Some(sas)) = request.start_sas().await {
                            watch_sas(app.clone(), identity.clone(), identity_id.clone(), sas);
                        }
                    }
                }
                VerificationRequestState::Transitioned { verification: Verification::SasV1(sas) } => {
                    watch_sas(app.clone(), identity.clone(), identity_id.clone(), sas);
                    break;
                }
                VerificationRequestState::Done => { emit_verification(&app, &identity_id, json!({ "state": "done" })); break; }
                VerificationRequestState::Cancelled(info) => {
                    emit_verification(&app, &identity_id, json!({ "state": "cancelled", "reason": info.reason() }));
                    break;
                }
                _ => {}
            }
        }
    });
}

fn watch_sas(app: AppHandle, identity: Arc<Identity>, identity_id: String, sas: SasVerification) {
    *identity.sas.lock().unwrap() = Some(sas.clone());
    tokio::spawn(async move {
        if !sas.we_started() {
            let _ = sas.accept().await;
        }
        let mut changes = sas.changes();
        while let Some(state) = changes.next().await {
            match state {
                SasState::KeysExchanged { emojis, .. } => {
                    let list: Vec<Value> = emojis
                        .map(|e| e.emojis.iter().map(|x| json!({ "symbol": x.symbol, "name": x.description })).collect())
                        .unwrap_or_default();
                    let device = sas.other_device();
                    emit_verification(&app, &identity_id, json!({
                        "state": "emoji", "emoji": list,
                        "otherDevice": device.display_name().unwrap_or(device.device_id().as_str()),
                    }));
                }
                SasState::Done { .. } => { emit_verification(&app, &identity_id, json!({ "state": "done" })); break; }
                SasState::Cancelled(info) => { emit_verification(&app, &identity_id, json!({ "state": "cancelled", "reason": info.reason() })); break; }
                _ => {}
            }
        }
    });
}

// "Verify with another device": asks the user's other signed-in devices.
#[tauri::command]
pub async fn matrix_verify_start(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<(), String> {
    let identity = require(&app, &state, &identity_id).await?;
    let c = &identity.client;
    let user_id = c.user_id().ok_or("not signed in")?.to_owned();
    let own = c.encryption().get_user_identity(&user_id).await.map_err(err)?.ok_or("This account has no cross-signing identity yet. Set it up in Element first.")?;
    let request = own.request_verification().await.map_err(err)?;
    *identity.verification.lock().unwrap() = Some(request.clone());
    emit_verification(&app, &identity_id, json!({ "state": "requested" }));
    watch_request(app.clone(), identity.clone(), identity_id, request);
    Ok(())
}

// Accepts a verification another device started.
#[tauri::command]
pub async fn matrix_verify_accept(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<(), String> {
    let identity = require(&app, &state, &identity_id).await?;
    let request = identity.verification.lock().unwrap().clone().ok_or("No verification is waiting.")?;
    request.accept().await.map_err(err)?;
    watch_request(app.clone(), identity.clone(), identity_id, request);
    Ok(())
}

#[tauri::command]
pub async fn matrix_verify_confirm(app: AppHandle, state: State<'_, MatrixState>, identity_id: String, matches: bool) -> Result<(), String> {
    let identity = require(&app, &state, &identity_id).await?;
    let sas = identity.sas.lock().unwrap().clone().ok_or("No emoji comparison in progress.")?;
    if matches { sas.confirm().await.map_err(err) } else { sas.mismatch().await.map_err(err) }
}

#[tauri::command]
pub async fn matrix_verify_cancel(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<(), String> {
    let identity = require(&app, &state, &identity_id).await?;
    let sas = identity.sas.lock().unwrap().take();
    let request = identity.verification.lock().unwrap().take();
    if let Some(sas) = sas { let _ = sas.cancel().await; }
    if let Some(request) = request { let _ = request.cancel().await; }
    Ok(())
}

// Recovery key or security phrase: unlocks the cross-signing keys (which
// verifies this device) and the key backup, from which room keys are then
// fetched as they're needed.
#[tauri::command]
pub async fn matrix_recover(app: AppHandle, state: State<'_, MatrixState>, identity_id: String, key: String) -> Result<Value, String> {
    let identity = require(&app, &state, &identity_id).await?;
    // Pasted keys often carry line breaks or extra spaces.
    let cleaned = key.split_whitespace().collect::<Vec<_>>().join(" ");
    identity.client.encryption().recovery().recover(&cleaned).await.map_err(|e| format!("That key didn't work: {}", e))?;
    matrix_status(app, state, identity_id).await
}

// "Get your keys" (22h): fetch every encrypted room's keys from the key
// backup now, rather than one by one as events fail to decrypt. Progress
// is real, counted in rooms (the backup doesn't say how many keys it
// holds per room up front). Runs in the background; the page can close
// the dialog and keep going.
#[tauri::command]
pub async fn matrix_restore_keys(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<(), String> {
    let identity = require(&app, &state, &identity_id).await?;
    let client = identity.client.clone();
    let id = identity_id.clone();
    tokio::spawn(async move {
        let rooms: Vec<_> = client.joined_rooms().into_iter().filter(|r| r.encryption_state().is_encrypted()).collect();
        let total = rooms.len();
        let backups = client.encryption().backups();
        let mut failed = 0usize;
        for (i, room) in rooms.iter().enumerate() {
            let _ = app.emit(EVENT, json!({ "identityId": id, "type": "keys", "state": "restoring", "done": i, "total": total }));
            if backups.download_room_keys_for_room(room.room_id()).await.is_err() {
                failed += 1;
            }
        }
        let _ = app.emit(EVENT, json!({ "identityId": id, "type": "keys", "state": "done", "done": total, "total": total, "failed": failed }));
    });
    Ok(())
}

// ---------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------

fn room_summary(room: &matrix_sdk::Room) -> Value {
    json!({
        "roomId": room.room_id().to_string(),
        "name": room.cached_display_name().map(|n| n.to_string()).or_else(|| room.name()),
        "alias": room.canonical_alias().map(|a| a.to_string()),
        "encrypted": room.encryption_state().is_encrypted(),
        "memberCount": room.joined_members_count(),
    })
}

// The rooms this identity has joined, for the room picker.
#[tauri::command]
pub async fn matrix_rooms(app: AppHandle, state: State<'_, MatrixState>, identity_id: String) -> Result<Value, String> {
    let identity = require(&app, &state, &identity_id).await?;
    let rooms: Vec<Value> = identity.client.joined_rooms().iter().map(room_summary).collect();
    Ok(Value::Array(rooms))
}

// Who can see a room-connected project (tracker caa26e8d): members and
// their servers, plus whether the room is encrypted (880faf6b).
#[tauri::command]
pub async fn matrix_room_info(app: AppHandle, state: State<'_, MatrixState>, identity_id: String, room_id: String) -> Result<Value, String> {
    let identity = require(&app, &state, &identity_id).await?;
    let room_id = RoomId::parse(&room_id).map_err(err)?;
    let room = identity.client.get_room(&room_id).ok_or("You're not in that room.")?;
    let encrypted = room.latest_encryption_state().await.map(|s| s.is_encrypted()).unwrap_or(false);
    let members = room.members(RoomMemberships::JOIN).await.map_err(err)?;
    let mut servers: Vec<String> = members.iter().map(|m| m.user_id().server_name().to_string()).collect();
    servers.sort();
    servers.dedup();
    let mut summary = room_summary(&room);
    if let Some(obj) = summary.as_object_mut() {
        obj.insert("encrypted".into(), json!(encrypted));
        obj.insert("members".into(), json!(members.iter().map(|m| m.user_id().to_string()).collect::<Vec<_>>()));
        obj.insert("servers".into(), json!(servers));
    }
    Ok(summary)
}

// One request from the page's Matrix code, as if it were a fetch(). See
// the module comment. `path` includes the query string; `body` is base64.
#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CsRequest {
    method: String,
    path: String,
    body: Option<String>,
    content_type: Option<String>,
}

pub enum Route {
    Messages { room_id: String, query: String },
    Send { room_id: String, event_type: String, txn_id: String },
    Passthrough,
}

fn percent_decode(s: &str) -> String {
    url::form_urlencoded::parse(format!("x={}", s.replace('+', "%2B")).as_bytes())
        .next()
        .map(|(_, v)| v.into_owned())
        .unwrap_or_default()
}

pub fn route(method: &str, path: &str) -> Result<Route, String> {
    if !path.starts_with("/_matrix/") || path.contains("/../") || path.contains("://") {
        return Err("Only Matrix API paths on this session's homeserver are allowed.".into());
    }
    let (p, query) = path.split_once('?').unwrap_or((path, ""));
    let parts: Vec<&str> = p.split('/').collect();
    // ["", "_matrix", "client", "v3", "rooms", "{room}", ...]
    if parts.len() >= 7 && parts[1] == "_matrix" && parts[2] == "client" && parts[4] == "rooms" {
        let room_id = percent_decode(parts[5]);
        if method == "GET" && parts[6] == "messages" && parts.len() == 7 {
            return Ok(Route::Messages { room_id, query: query.to_string() });
        }
        if method == "PUT" && parts[6] == "send" && parts.len() == 9 {
            return Ok(Route::Send { room_id, event_type: percent_decode(parts[7]), txn_id: percent_decode(parts[8]) });
        }
    }
    Ok(Route::Passthrough)
}

fn response(status: u16, content_type: &str, body: &[u8]) -> Value {
    json!({ "status": status, "contentType": content_type, "body": B64.encode(body) })
}

fn json_response(status: u16, value: &Value) -> Value {
    response(status, "application/json", value.to_string().as_bytes())
}

fn room_of(client: &Client, room_id: &str) -> Result<matrix_sdk::Room, Value> {
    let id: OwnedRoomId = RoomId::parse(room_id).map_err(|_| json_response(400, &json!({ "errcode": "M_INVALID_PARAM" })))?;
    client.get_room(&id).ok_or_else(|| json_response(404, &json!({ "errcode": "M_NOT_FOUND", "error": "Not in this room" })))
}

async fn messages(client: &Client, room_id: &str, query: &str) -> Value {
    let room = match room_of(client, room_id) { Ok(r) => r, Err(resp) => return resp };
    let params: HashMap<String, String> = url::form_urlencoded::parse(query.as_bytes()).into_owned().collect();
    let mut options = if params.get("dir").map(String::as_str) == Some("f") { MessagesOptions::forward() } else { MessagesOptions::backward() };
    options = options.from(params.get("from").map(String::as_str));
    options.limit = params.get("limit").and_then(|l| l.parse::<u32>().ok()).map(UInt::from).unwrap_or(uint!(50));
    // The type filter can't go to the server: in an encrypted room every
    // event's type there is m.room.encrypted. It's applied after
    // decryption instead.
    let wanted: Option<Vec<String>> = params
        .get("filter")
        .and_then(|f| serde_json::from_str::<Value>(f).ok())
        .and_then(|f| f.get("types").cloned())
        .and_then(|t| serde_json::from_value(t).ok());
    options.filter = RoomEventFilter::default();
    match room.messages(options).await {
        Ok(page) => {
            let mut chunk = Vec::new();
            let mut undecryptable = 0u32;
            for ev in page.chunk {
                let raw: Value = match serde_json::from_str(ev.raw().json().get()) { Ok(v) => v, Err(_) => continue };
                let ty = raw.get("type").and_then(Value::as_str).unwrap_or("");
                if ty == "m.room.encrypted" {
                    undecryptable += 1;
                    continue;
                }
                if wanted.as_ref().map(|w| w.iter().any(|t| t == ty)).unwrap_or(true) {
                    chunk.push(raw);
                }
            }
            json_response(200, &json!({ "chunk": chunk, "start": page.start, "end": page.end, "wigwag_undecryptable": undecryptable }))
        }
        Err(e) => json_response(502, &json!({ "errcode": "M_UNKNOWN", "error": e.to_string() })),
    }
}

async fn send(client: &Client, room_id: &str, event_type: &str, txn_id: &str, body: &[u8]) -> Value {
    let room = match room_of(client, room_id) { Ok(r) => r, Err(resp) => return resp };
    let content: Value = match serde_json::from_slice(body) { Ok(v) => v, Err(e) => return json_response(400, &json!({ "errcode": "M_NOT_JSON", "error": e.to_string() })) };
    let txn = TransactionId::new();
    let txn_ref: &TransactionId = if txn_id.is_empty() { &txn } else { txn_id.into() };
    match room.send_raw(event_type, content).with_transaction_id(txn_ref).await {
        Ok(result) => json_response(200, &json!({ "event_id": result.response.event_id.to_string() })),
        Err(e) => {
            let status = match e.as_client_api_error().map(|c| c.status_code.as_u16()) { Some(s) => s, None => 502 };
            json_response(status, &json!({ "errcode": "M_UNKNOWN", "error": e.to_string() }))
        }
    }
}

async fn passthrough(client: &Client, req: &CsRequest, body: Vec<u8>) -> Result<Value, String> {
    let token = client.access_token().ok_or("not signed in")?;
    let base = client.homeserver();
    let url = base.join(req.path.trim_start_matches('/')).map_err(err)?;
    if url.origin() != base.origin() {
        return Err("Only this session's homeserver.".into());
    }
    let http = reqwest::Client::new();
    let method = reqwest::Method::from_bytes(req.method.as_bytes()).map_err(err)?;
    let mut builder = http.request(method, url).bearer_auth(token);
    if !body.is_empty() || req.method != "GET" {
        builder = builder.header("Content-Type", req.content_type.clone().unwrap_or_else(|| "application/json".into())).body(body);
    }
    let res = builder.send().await.map_err(err)?;
    let status = res.status().as_u16();
    let ct = res.headers().get("content-type").and_then(|v| v.to_str().ok()).unwrap_or("application/octet-stream").to_string();
    let bytes = res.bytes().await.map_err(err)?;
    Ok(response(status, &ct, &bytes))
}

#[tauri::command]
pub async fn matrix_cs_request(app: AppHandle, state: State<'_, MatrixState>, identity_id: String, request: CsRequest) -> Result<Value, String> {
    let identity = require(&app, &state, &identity_id).await?;
    let body = match &request.body { Some(b) => B64.decode(b).map_err(err)?, None => Vec::new() };
    let client = &identity.client;
    Ok(match route(&request.method, &request.path)? {
        Route::Messages { room_id, query } => messages(client, &room_id, &query).await,
        Route::Send { room_id, event_type, txn_id } => send(client, &room_id, &event_type, &txn_id, &body).await,
        Route::Passthrough => passthrough(client, &request, body).await?,
    })
}

// ---------------------------------------------------------------------
// Room windows
// ---------------------------------------------------------------------
//
// A room opens in its own desktop window running the same room bridge as
// the Element widget (room.html, from bridges/wigwag-matrix-host.html),
// with a transport that reads and writes through matrix_cs_request
// above. Connecting a local project hands its signed project file to
// that window once, through here, rather than through the URL.

#[derive(Default)]
pub struct RoomHandoffs(StdMutex<HashMap<String, String>>);

#[tauri::command]
pub fn open_room_window(
    app: AppHandle,
    handoffs: State<'_, RoomHandoffs>,
    identity_id: String,
    room_id: String,
    room_name: String,
    project_file: Option<String>,
) -> Result<(), String> {
    let mut nonce = [0u8; 12];
    getrandom::fill(&mut nonce).map_err(err)?;
    let token = nonce.iter().map(|b| format!("{:02x}", b)).collect::<String>();
    if let Some(text) = project_file {
        handoffs.0.lock().unwrap().insert(token.clone(), text);
    }
    let query: String = url::form_urlencoded::Serializer::new(String::new())
        .append_pair("desktopIdentity", &identity_id)
        .append_pair("roomId", &room_id)
        .append_pair("handoff", &token)
        .finish();
    let label = format!("room-{}", token);
    let url = tauri::WebviewUrl::App(format!("room.html?{}", query).into());
    crate::build_wigwag_window(&app, label, url, format!("Wigwag — {}", room_name)).map_err(err)?;
    Ok(())
}

// The room window takes its project file (if any) exactly once.
#[tauri::command]
pub fn take_room_handoff(handoffs: State<'_, RoomHandoffs>, token: String) -> Option<String> {
    handoffs.0.lock().unwrap().remove(&token)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn server_from_email_user_id_and_url() {
        assert_eq!(server_from_input("tom@element.io"), "element.io");
        assert_eq!(server_from_input(" @tom:matrix.org "), "matrix.org");
        assert_eq!(server_from_input("https://matrix.example.org"), "https://matrix.example.org");
        assert_eq!(server_from_input("example.org"), "example.org");
    }

    #[test]
    fn routes_messages_and_send_through_the_sdk() {
        match route("GET", "/_matrix/client/v3/rooms/%21abc%3Aexample.org/messages?dir=b&limit=5").unwrap() {
            Route::Messages { room_id, query } => { assert_eq!(room_id, "!abc:example.org"); assert_eq!(query, "dir=b&limit=5"); }
            _ => panic!("expected messages"),
        }
        match route("PUT", "/_matrix/client/v3/rooms/%21abc%3Aexample.org/send/work.wigwag.entry/txn1").unwrap() {
            Route::Send { room_id, event_type, txn_id } => {
                assert_eq!(room_id, "!abc:example.org");
                assert_eq!(event_type, "work.wigwag.entry");
                assert_eq!(txn_id, "txn1");
            }
            _ => panic!("expected send"),
        }
        assert!(matches!(route("GET", "/_matrix/client/v3/rooms/%21a%3Ab/state/m.room.name/").unwrap(), Route::Passthrough));
    }

    #[test]
    fn refuses_anything_but_matrix_paths() {
        assert!(route("GET", "https://evil.example/_matrix/x").is_err());
        assert!(route("GET", "/other").is_err());
        assert!(route("GET", "/_matrix/../admin").is_err());
    }

    #[test]
    fn identity_ids_become_safe_folder_names() {
        assert_eq!(safe_dir_name("id_abc-123"), "id_abc-123");
        assert_eq!(safe_dir_name("../x"), "2e2e2f78");
    }
}

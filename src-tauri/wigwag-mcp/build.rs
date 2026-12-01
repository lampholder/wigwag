// Single source of truth for the bundle identifier: read it straight out
// of ../tauri.conf.json at compile time rather than hand-copying the
// string into this crate too, where it could silently drift out of sync
// with the real app identifier mcp_socket.rs's app_data_dir() resolves
// against.
fn main() {
    let conf_path = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../tauri.conf.json");
    println!("cargo:rerun-if-changed={}", conf_path.display());
    let raw = std::fs::read_to_string(&conf_path)
        .unwrap_or_else(|e| panic!("wigwag-mcp/build.rs: failed to read {}: {e}", conf_path.display()));
    let json: serde_json::Value =
        serde_json::from_str(&raw).unwrap_or_else(|e| panic!("wigwag-mcp/build.rs: failed to parse {}: {e}", conf_path.display()));
    let identifier = json
        .get("identifier")
        .and_then(|v| v.as_str())
        .unwrap_or_else(|| panic!("wigwag-mcp/build.rs: no \"identifier\" field in {}", conf_path.display()));
    println!("cargo:rustc-env=WIGWAG_BUNDLE_ID={identifier}");
}

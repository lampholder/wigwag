// Files from outside the app's own storage that the user has handed it:
// dropped onto a window, or opened with the app (the .wigwag file
// association -- double-click in Finder/Explorer, "Open With", or a path
// on the command line).
//
// `granted` is every such path this run. read_external_file only reads a
// granted path, so script in the page can never read an arbitrary file on
// disk: only what the user dropped or opened.
//
// `pending_open` is the opened project files the page hasn't picked up yet.
// A file opened at launch arrives before the page is listening, so the page
// takes the queue on start (take_pending_open_files), and again whenever it
// hears wigwag://open-files.
use std::collections::HashSet;
use std::path::{Path, PathBuf};
use std::sync::Mutex;
use tauri::{AppHandle, Emitter, Manager};

#[derive(Default)]
pub struct ExternalFiles {
    granted: Mutex<HashSet<PathBuf>>,
    pending_open: Mutex<Vec<String>>,
    // wigwag: links the OS asked the app to open (tracker 1abe9334), the
    // same take-on-start-and-on-event shape as pending_open.
    pending_links: Mutex<Vec<String>>,
}

impl ExternalFiles {
    pub fn grant(&self, path: &Path) {
        if let Ok(real) = path.canonicalize() {
            self.granted.lock().unwrap().insert(real);
        }
    }
    pub fn is_granted(&self, path: &Path) -> bool {
        match path.canonicalize() {
            Ok(real) => self.granted.lock().unwrap().contains(&real),
            Err(_) => false,
        }
    }
}

pub const PROJECT_FILE_EXT: &str = "wigwag";

pub fn is_project_file(path: &Path) -> bool {
    path.extension()
        .and_then(|e| e.to_str())
        .map(|e| e.eq_ignore_ascii_case(PROJECT_FILE_EXT))
        .unwrap_or(false)
}

// Files the OS asked the app to open. Only .wigwag files are taken; each is
// granted for reading and queued for the page.
pub fn open_paths(app: &AppHandle, paths: Vec<PathBuf>) {
    let state = app.state::<ExternalFiles>();
    let mut opened = Vec::new();
    for path in paths {
        if is_project_file(&path) && path.is_file() {
            state.grant(&path);
            opened.push(path.to_string_lossy().to_string());
        }
    }
    if opened.is_empty() {
        return;
    }
    state.pending_open.lock().unwrap().extend(opened);
    let _ = app.emit("wigwag://open-files", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

// Paths on a command line: the file association on Windows and Linux
// launches the app with the file's path as an argument.
pub fn paths_from_args<I: IntoIterator<Item = String>>(args: I) -> Vec<PathBuf> {
    args.into_iter()
        .filter(|a| !a.starts_with('-'))
        .map(PathBuf::from)
        .collect()
}

#[tauri::command]
pub fn take_pending_open_files(state: tauri::State<'_, ExternalFiles>) -> Vec<String> {
    std::mem::take(&mut *state.pending_open.lock().unwrap())
}

// wigwag: links the OS hands over (tracker 1abe9334): clicked in another
// app, or used to launch this one. Only wigwag: URLs of a sane length are
// taken; the page parses and resolves them, exactly as it does a link
// clicked inside the app.
pub const LINK_SCHEME: &str = "wigwag:";
const MAX_LINK_LENGTH: usize = 4096;

pub fn accept_link(url: &str) -> bool {
    url.len() <= MAX_LINK_LENGTH && url.get(..LINK_SCHEME.len()).map(|p| p.eq_ignore_ascii_case(LINK_SCHEME)).unwrap_or(false)
}

pub fn open_links(app: &AppHandle, urls: Vec<String>) {
    let links: Vec<String> = urls.into_iter().filter(|u| accept_link(u)).collect();
    if links.is_empty() {
        return;
    }
    app.state::<ExternalFiles>().pending_links.lock().unwrap().extend(links);
    let _ = app.emit("wigwag://open-links", ());
    if let Some(window) = app.get_webview_window("main") {
        let _ = window.unminimize();
        let _ = window.set_focus();
    }
}

#[tauri::command]
pub fn take_pending_open_links(state: tauri::State<'_, ExternalFiles>) -> Vec<String> {
    std::mem::take(&mut *state.pending_links.lock().unwrap())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn only_wigwag_links_are_taken() {
        assert!(accept_link("wigwag:/project/abc/issue/def"));
        assert!(accept_link("WIGWAG:/project/abc"));
        assert!(!accept_link("https://example.org"));
        assert!(!accept_link("file:///etc/passwd"));
        assert!(!accept_link("wig"));
        assert!(!accept_link(&format!("wigwag:/project/{}", "x".repeat(5000))));
    }
}

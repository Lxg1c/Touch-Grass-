//! Windows update checks run independently of the tray, UI and sync runtime.
//! Only a native button can request a download. GitHub supplies version hints,
//! never executable paths, commands or the verification key.
use ring::signature::{ED25519, UnparsedPublicKey};
use serde::{Deserialize, Serialize};
use std::{
    env, fmt, fs,
    io::{self, BufRead, BufReader, Read, Write},
    os::windows::process::CommandExt,
    path::{Path, PathBuf},
    process::{Command, Stdio},
    sync::{Mutex, OnceLock, mpsc},
    time::Duration,
};

#[cfg(test)]
mod tests;

const RELEASES: &str = "https://api.github.com/repos/Lxg1c/Touch-Grass-/releases?per_page=30";
const DOWNLOADS: &str = "https://github.com/Lxg1c/Touch-Grass-/releases/download";
const SETUP: &str = "TouchGrass-Windows-Setup.zip";
const SIGNATURE: &str = "TouchGrass-Windows-Setup.zip.sig";
const ZIP_LIMIT: u64 = 64 * 1024 * 1024;
const DAY: i64 = 86_400;
const KEY: [u8; 32] = [
    0x52, 0xc7, 0x24, 0x8d, 0x3f, 0xa3, 0xe1, 0x96, 0x3c, 0x71, 0x78, 0xb3, 0xf2, 0x9e, 0xec, 0x02,
    0x72, 0x69, 0x73, 0xc9, 0x12, 0xfa, 0x8b, 0x3a, 0xf3, 0xf9, 0xcc, 0x3f, 0x52, 0xd8, 0xaf, 0xdf,
];

#[derive(Debug, Clone, Copy, Eq, PartialEq, Ord, PartialOrd, Serialize, Deserialize)]
pub struct Version(u16, u16, u16);

impl fmt::Display for Version {
    fn fmt(&self, f: &mut fmt::Formatter<'_>) -> fmt::Result {
        write!(f, "{}.{}.{}", self.0, self.1, self.2)
    }
}

impl Version {
    fn parse(value: &str) -> Option<Self> {
        let mut fields = value.split('.');
        let mut part = || fields.next()?.parse().ok();
        let version = Self(part()?, part()?, part()?);
        (value == version.to_string()).then_some(version)
    }

    fn current() -> Self {
        Self::parse(env!("CARGO_PKG_VERSION")).expect("three integer version components")
    }

    fn tag(self) -> String {
        format!("v{self}-preview")
    }
}

#[derive(Deserialize)]
struct Asset {
    name: String,
    state: String,
    size: u64,
}

#[derive(Deserialize)]
struct Release {
    tag_name: String,
    draft: bool,
    assets: Vec<Asset>,
}

fn latest(releases: Vec<Release>) -> Option<Version> {
    releases
        .into_iter()
        .filter_map(|release| {
            let tag = release
                .tag_name
                .strip_prefix('v')?
                .strip_suffix("-preview")?;
            let uploaded = |name| {
                release
                    .assets
                    .iter()
                    .find(|a| a.name == name && a.state == "uploaded")
            };
            if release.draft
                || uploaded(SIGNATURE)?.size != 64
                || !(1..=ZIP_LIMIT).contains(&uploaded(SETUP)?.size)
            {
                return None;
            }
            Version::parse(tag)
        })
        .max()
}

#[derive(Debug, Clone, Copy, Eq, PartialEq)]
pub enum Status {
    Checking,
    Manual,
    Current,
    CheckFailed,
    Available(Version, bool),
    Downloading,
    Unverified,
    Failed,
    Ready,
}

#[derive(Debug, Clone, Copy, Eq, PartialEq)]
pub enum Action {
    Check,
    Download(Version, bool),
    OpenFolder,
}

impl Status {
    pub fn action(self) -> Option<Action> {
        match self {
            Self::Checking | Self::Downloading => None,
            Self::Available(v, installed) => Some(Action::Download(v, installed)),
            Self::Ready => Some(Action::OpenFolder),
            _ => Some(Action::Check),
        }
    }
}

static STATUS: Mutex<Status> = Mutex::new(Status::Checking);
enum Message {
    Auto(bool),
    Request(Action, &'static str),
}
static REQUESTS: OnceLock<mpsc::Sender<Message>> = OnceLock::new();

pub fn auto(enabled: bool) {
    if let Some(tx) = REQUESTS.get() {
        let _ = tx.send(Message::Auto(enabled));
    }
}

pub fn status() -> Status {
    *STATUS.lock().unwrap()
}

pub fn request(action: Action, error: &'static str) {
    let mut state = STATUS.lock().unwrap();
    if state.action() != Some(action) {
        return;
    }
    if !matches!(action, Action::OpenFolder) {
        *state = if action == Action::Check {
            Status::Checking
        } else {
            Status::Downloading
        };
    }
    if REQUESTS
        .get()
        .is_none_or(|tx| tx.send(Message::Request(action, error)).is_err())
    {
        *state = Status::Failed;
    }
}

#[derive(Serialize, Deserialize)]
struct Check {
    time: i64,
    latest: Option<Version>,
    #[serde(default)]
    failed: bool,
}

impl Check {
    fn delay(&self, now: i64) -> Duration {
        let age = now.saturating_sub(self.time);
        if (0..DAY).contains(&age) {
            Duration::from_secs((DAY - age) as u64)
        } else {
            Duration::ZERO
        }
    }

    fn status(&self) -> Status {
        if self.failed {
            return Status::CheckFailed;
        }
        match self.latest {
            Some(v) if v > Version::current() => Status::Available(v, installed()),
            _ => Status::Current,
        }
    }

    fn run() -> Self {
        let releases = fetch(RELEASES, 4 * 1024 * 1024)
            .ok()
            .and_then(|bytes| serde_json::from_slice::<Vec<Release>>(&bytes).ok());
        Self {
            time: chrono::Utc::now().timestamp(),
            failed: releases.is_none(),
            latest: releases.and_then(latest),
        }
    }
}

pub fn start() {
    let (tx, rx) = mpsc::channel();
    if REQUESTS.set(tx).is_err() {
        return;
    }
    if std::thread::Builder::new()
        .name("updates".into())
        .spawn(move || run(rx))
        .is_err()
    {
        *STATUS.lock().unwrap() = Status::CheckFailed;
    }
}

fn run(rx: mpsc::Receiver<Message>) {
    let Ok(dir) = crate::data_dir() else { return };
    let mut automatic = crate::native::Ui::config()["dailyUpdates"]
        .as_bool()
        .unwrap_or(true);
    let cache = dir.join("update-check.json");
    let now = || chrono::Utc::now().timestamp();
    let mut check = fs::read(&cache)
        .ok()
        .and_then(|bytes| serde_json::from_slice::<Check>(&bytes).ok());
    if let Some(record) = &check
        && !record.delay(now()).is_zero()
    {
        *STATUS.lock().unwrap() = record.status();
    } else if !automatic {
        *STATUS.lock().unwrap() = Status::Manual;
    }
    let mut folder = None;
    loop {
        let delay = check.as_ref().map_or(Duration::ZERO, |c| c.delay(now()));
        let event = if automatic {
            rx.recv_timeout(delay)
        } else {
            rx.recv().map_err(|_| mpsc::RecvTimeoutError::Disconnected)
        };
        let next = match event {
            Err(mpsc::RecvTimeoutError::Disconnected) => return,
            Ok(Message::Auto(enabled)) => {
                automatic = enabled;
                continue;
            }
            Ok(Message::Request(Action::Download(version, setup), error)) => {
                if check.as_ref().and_then(|c| c.latest) != Some(version)
                    || version <= Version::current()
                    || setup != installed()
                {
                    Status::Failed
                } else {
                    match download(version, setup, &dir, error) {
                        Ok(None) => return, // the installer will restart this copy
                        Ok(Some(path)) => {
                            folder = Some(path);
                            reveal(folder.as_deref())
                        }
                        Err(state) => state,
                    }
                }
            }
            Ok(Message::Request(Action::OpenFolder, _)) => reveal(folder.as_deref()),
            Ok(Message::Request(Action::Check, _)) | Err(mpsc::RecvTimeoutError::Timeout) => {
                *STATUS.lock().unwrap() = Status::Checking;
                let record = Check::run();
                // Failed checks count for today too. The manual button always retries.
                let _ = crate::server::persist(&cache, &record);
                let state = record.status();
                check = Some(record);
                state
            }
        };
        *STATUS.lock().unwrap() = next;
    }
}

fn installed() -> bool {
    let Some(base) = env::var_os("LOCALAPPDATA") else {
        return false;
    };
    let root = PathBuf::from(base).join(r"Programs\TouchGrass");
    let Ok(target) = root.join("TouchGrass-Windows-x64.exe").canonicalize() else {
        return false;
    };
    root.join("installed-files.json").is_file()
        && env::current_exe()
            .and_then(fs::canonicalize)
            .is_ok_and(|exe| exe == target)
}

fn system(relative: &str) -> io::Result<Command> {
    let root = PathBuf::from(env::var_os("SystemRoot").ok_or(io::ErrorKind::NotFound)?);
    if !root.is_absolute() {
        return Err(io::ErrorKind::InvalidInput.into());
    }
    let mut command = Command::new(root.join(relative));
    command
        .creation_flags(0x08000000) // CREATE_NO_WINDOW
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::null());
    Ok(command)
}

// Use Windows' bundled curl with system TLS and no user configuration files.
fn fetch(url: &str, max: u64) -> io::Result<Vec<u8>> {
    let mut child = system(r"System32\curl.exe")?
        .args([
            "--disable",
            "--fail",
            "--silent",
            "--location",
            "--max-redirs",
            "5",
            "--proto",
            "=https",
            "--proto-redir",
            "=https",
            "--connect-timeout",
            "8",
            "--max-time",
            if max == ZIP_LIMIT { "180" } else { "25" },
            "--user-agent",
            concat!("TouchGrass/", env!("CARGO_PKG_VERSION")),
            "--max-filesize",
            &max.to_string(),
            "--url",
            url,
        ])
        .spawn()?;
    let mut bytes = vec![];
    let read = child
        .stdout
        .take()
        .unwrap()
        .take(max + 1)
        .read_to_end(&mut bytes);
    if read.is_err() || bytes.len() as u64 > max {
        let _ = child.kill();
    }
    if !child.wait()?.success() || read.is_err() || bytes.len() as u64 > max {
        return Err(io::Error::other("Update fetch failed"));
    }
    Ok(bytes)
}

fn verified(version: Version, archive: &[u8], signature: &[u8], key: &[u8; 32]) -> bool {
    let mut message = format!("{SETUP}\n{}\n", version.tag()).into_bytes();
    message.extend_from_slice(archive);
    UnparsedPublicKey::new(&ED25519, key)
        .verify(&message, signature)
        .is_ok()
}

fn download(
    version: Version,
    setup: bool,
    base: &Path,
    error: &str,
) -> Result<Option<PathBuf>, Status> {
    let url = format!("{DOWNLOADS}/{}", version.tag());
    let signature = fetch(&format!("{url}/{SIGNATURE}"), 64).map_err(|_| Status::Failed)?;
    let archive = fetch(&format!("{url}/{SETUP}"), ZIP_LIMIT).map_err(|_| Status::Failed)?;
    if !verified(version, &archive, &signature, &KEY) {
        return Err(Status::Unverified);
    }
    stage(version, setup, base, error, &archive).map_err(|_| Status::Failed)
}

fn reveal(folder: Option<&Path>) -> Status {
    if let Some(path) = folder
        && path.is_dir()
        && system("explorer.exe")
            .and_then(|mut cmd| cmd.arg(path).stdout(Stdio::null()).spawn())
            .is_ok()
    {
        Status::Ready
    } else {
        Status::Failed
    }
}

fn stage(
    version: Version,
    setup: bool,
    base: &Path,
    error: &str,
    archive: &[u8],
) -> io::Result<Option<PathBuf>> {
    let updates = base.join("Updates");
    fs::create_dir_all(&updates)?;
    let dir = tempfile::Builder::new()
        .prefix(&format!("TouchGrass-{version}-"))
        .tempdir_in(updates)?;
    // Send verified bytes over a pipe. Never fetch or reopen a ZIP by filename.
    // The helper sees no network strings or interpolated script fragments.
    let mut child = system(r"System32\WindowsPowerShell\v1.0\powershell.exe")?
        .args([
            "-NoLogo",
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "RemoteSigned",
            "-Command",
            include_str!("../windows/Update.ps1"),
        ])
        .env("TG_VERSION", version.to_string())
        .env("TG_FOLDER", dir.path())
        .env(
            "TG_PARENT",
            if setup {
                std::process::id().to_string()
            } else {
                String::new()
            },
        )
        .env("TG_FAILED", error)
        .stdin(Stdio::piped())
        .spawn()?;
    let mut response = String::new();
    if child.stdin.take().unwrap().write_all(archive).is_err()
        || BufReader::new(child.stdout.take().unwrap())
            .read_line(&mut response)
            .is_err()
        || response.trim() != "READY"
    {
        let _ = child.kill();
        let _ = child.wait();
        return Err(io::Error::other("Update preparation failed"));
    }
    if !setup {
        if child.wait()?.success() {
            return Ok(Some(dir.keep()));
        }
    } else if crate::windows_tray::exit_for_update() {
        let _ = dir.keep();
        return Ok(None);
    } else {
        let _ = child.kill();
        let _ = child.wait();
    }
    Err(io::Error::other("Could not start setup"))
}

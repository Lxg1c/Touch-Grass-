//! Foreground-only desktop limits. No background enumeration or process termination.
//! Call these blocking functions only while the user has enabled local app limits.

/// Accept exact executable basenames on Windows and bundle identifiers on macOS.
/// Store the lowercase form for comparison with `foreground()`.
pub fn valid_app(name: &str) -> bool {
    platform::valid(name)
}

/// A protected, inaccessible or changing foreground window counts as no activity.
pub fn foreground() -> Option<String> {
    platform::inspect(None)
}

/// Re-check the foreground app at the point of action. The caller must pass a
/// name the user selected explicitly, never a name learned just by polling.
pub fn hide_current(expected: &str) -> bool {
    valid_app(expected) && platform::inspect(Some(&expected.to_lowercase())).is_some()
}

// Keep the app, browser controls and terminals available to pause or stop the timer.
#[cfg(any(windows, target_os = "macos", test))]
fn protected(name: &str) -> bool {
    const FAMILIES: &[&str] = &[
        "tempo",
        "touchgrass",
        "browser",
        "chrome",
        "chromium",
        "firefox",
        "msedge",
        "brave",
        "safari",
        "vivaldi",
        "opera",
        "librewolf",
        "waterfox",
        "torbrowser",
        "floorp",
        "duckduckgo",
        "yandex",
        "terminal",
        "iterm",
        "alacritty",
        "ghostty",
        "wezterm",
        "powershell",
        "hyperterm",
        "kitty",
    ];
    FAMILIES.iter().any(|family| name.contains(family))
}

#[cfg(any(windows, test))]
fn valid_exe(input: &str) -> bool {
    let name = input.to_lowercase();
    let Some(stem) = name.strip_suffix(".exe") else {
        return false;
    };
    if stem.is_empty()
        || name.encode_utf16().count() > 255
        || stem.starts_with(['.', ' '])
        || stem.ends_with(['.', ' '])
        || !stem
            .chars()
            .all(|c| c.is_alphanumeric() || " ._()-+".contains(c))
        || protected(stem)
    {
        return false;
    }
    !matches!(
        stem,
        "explorer"
            | "taskmgr"
            | "systemsettings"
            | "settings"
            | "control"
            | "mmc"
            | "regedit"
            | "rundll32"
            | "applicationframehost"
            | "runtimebroker"
            | "shellexperiencehost"
            | "startmenuexperiencehost"
            | "searchhost"
            | "searchapp"
            | "textinputhost"
            | "securityhealthsystray"
            | "sechealthui"
            | "system"
            | "winlogon"
            | "logonui"
            | "csrss"
            | "dwm"
            | "services"
            | "lsass"
            | "svchost"
            | "consent"
            | "lockapp"
            | "sihost"
            | "wininit"
            | "cmd"
            | "conhost"
            | "openconsole"
            | "wt"
            | "pwsh"
            | "wsl"
            | "bash"
            | "mintty"
            | "putty"
            | "conemu"
            | "conemu64"
            | "warp"
            | "hyper"
            | "iexplore"
            | "arc"
            | "zen"
            | "orion"
            | "edge"
            | "thorium"
    )
}

#[cfg(any(target_os = "macos", test))]
fn valid_bundle(input: &str) -> bool {
    let id = input.to_ascii_lowercase();
    id.len() <= 255
        && id.contains('.')
        && id.as_bytes()[0].is_ascii_alphabetic()
        && id.split('.').all(|part| {
            !part.is_empty() && part.bytes().all(|c| c.is_ascii_alphanumeric() || c == b'-')
        })
        && !id.ends_with(".exe")
        && !protected(&id)
        && ![
            "com.apple.",
            "com.microsoft.edgemac",
            "com.google.chrome",
            "org.mozilla.",
            "com.kagi.kagimac",
            "company.thebrowser.",
            "dev.warp.",
            "co.zeit.hyper",
            "app.zen-",
            "com.mitchellh.ghostty",
            "org.alacritty.",
        ]
        .iter()
        .any(|prefix| id.starts_with(prefix))
}

#[cfg(windows)]
mod platform {
    use std::os::windows::io::{AsRawHandle, FromRawHandle, OwnedHandle, RawHandle};
    use std::path::Path;

    pub(super) use super::valid_exe as valid;

    #[link(name = "user32")]
    unsafe extern "system" {
        fn GetForegroundWindow() -> RawHandle;
        fn GetShellWindow() -> RawHandle;
        fn GetDesktopWindow() -> RawHandle;
        fn GetWindowThreadProcessId(window: RawHandle, process: *mut u32) -> u32;
        fn IsWindowVisible(window: RawHandle) -> i32;
        fn IsIconic(window: RawHandle) -> i32;
        fn ShowWindowAsync(window: RawHandle, command: i32) -> i32;
    }

    #[link(name = "kernel32")]
    unsafe extern "system" {
        fn OpenProcess(access: u32, inherit: i32, process: u32) -> RawHandle;
        fn IsProcessCritical(handle: RawHandle, critical: *mut i32) -> i32;
        fn QueryFullProcessImageNameW(
            handle: RawHandle,
            flags: u32,
            path: *mut u16,
            size: *mut u32,
        ) -> i32;
        fn GetSystemWindowsDirectoryW(path: *mut u16, size: u32) -> u32;
    }

    fn image(process: &OwnedHandle) -> Option<String> {
        let mut critical = 1;
        let mut system = [0u16; 260];
        let mut path = vec![0u16; 32768];
        let mut size = path.len() as u32;
        // SAFETY: the owned process handle remains open throughout these calls.
        // Both output buffers carry their actual capacities in UTF-16 code units.
        let system_len = unsafe {
            if IsProcessCritical(process.as_raw_handle(), &mut critical) == 0
                || critical != 0
                || QueryFullProcessImageNameW(
                    process.as_raw_handle(),
                    0,
                    path.as_mut_ptr(),
                    &mut size,
                ) == 0
            {
                return None;
            }
            GetSystemWindowsDirectoryW(system.as_mut_ptr(), system.len() as u32) as usize
        };
        if system_len == 0 || system_len >= system.len() {
            return None;
        }
        let system = String::from_utf16(&system[..system_len])
            .ok()?
            .to_lowercase();
        let path = String::from_utf16(path.get(..size as usize)?)
            .ok()?
            .to_lowercase();
        let path = Path::new(&path);
        if !path.is_absolute() || path.starts_with(system) {
            return None;
        }
        let name = path.file_name()?.to_str()?;
        valid(name).then(|| name.to_owned())
    }

    pub(super) fn inspect(expected: Option<&str>) -> Option<String> {
        const PROCESS_QUERY_LIMITED_INFORMATION: u32 = 0x1000;
        const SW_MINIMIZE: i32 = 6;
        // SAFETY: user32 validates borrowed window handles. OpenProcess returns
        // NULL on failure and transfers ownership on success. Never close HWNDs.
        unsafe {
            let window = GetForegroundWindow();
            if window.is_null() || window == GetShellWindow() || window == GetDesktopWindow() {
                return None;
            }
            let mut pid = 0;
            let thread = GetWindowThreadProcessId(window, &mut pid);
            if thread == 0 || pid == 0 || pid == std::process::id() {
                return None;
            }
            let handle = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, 0, pid);
            if handle.is_null() {
                return None;
            }
            let process = OwnedHandle::from_raw_handle(handle);
            let name = image(&process)?;
            if expected.is_some_and(|target| target != name) {
                return None;
            }
            let mut owner = 0;
            if IsWindowVisible(window) == 0
                || IsIconic(window) != 0
                || GetWindowThreadProcessId(window, &mut owner) != thread
                || owner != pid
                || GetForegroundWindow() != window
            {
                return None;
            }
            if expected.is_some() && ShowWindowAsync(window, SW_MINIMIZE) == 0 {
                return None;
            }
            Some(name)
        }
    }
}

#[cfg(target_os = "macos")]
mod platform {
    pub(super) use super::valid_bundle as valid;
    use std::process::Command;

    // The host runs Tokio without an AppKit event loop. Use a short-lived
    // system bridge so NSWorkspace gets a fresh main-thread snapshot. The
    // script is constant. No user text is interpreted as code or shell syntax.
    const APPKIT: &str = r#"
        ObjC.import('AppKit');
        function run(args) {
            const workspace = $.NSWorkspace.sharedWorkspace;
            const app = workspace.frontmostApplication;
            if (!app || app.activationPolicy !== 0 || !app.isActive) return '';
            const path = ObjC.unwrap(app.executableURL.path);
            if (!path || /^\/(System|usr|Library\/Apple)\//i.test(path)) return '';
            const bundle = ObjC.unwrap(app.bundleIdentifier);
            if (!bundle) return '';
            const name = bundle.toLowerCase();
            if (args.length === 0) return name;
            if (args.length !== 1 || name !== args[0]) return '';
            const current = workspace.frontmostApplication;
            if (!current || current.processIdentifier !== app.processIdentifier ||
                !app.isActive || app.isTerminated) return '';
            return app.hide ? name : '';
        }
    "#;

    pub(super) fn inspect(expected: Option<&str>) -> Option<String> {
        let result = Command::new("/usr/bin/osascript")
            .args(["-l", "JavaScript", "-e", APPKIT])
            .args(expected)
            .output()
            .ok()?;
        if !result.status.success() {
            return None;
        }
        let name = std::str::from_utf8(&result.stdout).ok()?.trim();
        (valid(name) && expected.is_none_or(|target| target == name)).then(|| name.to_owned())
    }
}

#[cfg(not(any(windows, target_os = "macos")))]
mod platform {
    pub(super) fn valid(_: &str) -> bool {
        false
    }
    pub(super) fn inspect(_: Option<&str>) -> Option<String> {
        None
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn windows_requires_one_exact_executable_name() {
        for name in ["Discord.exe", "game 2 (x64).EXE", "Пример.exe", "a.b.exe"] {
            assert!(valid_exe(name), "{name}");
        }
        for name in [
            "",
            ".exe",
            " .exe",
            "discord",
            "game.exe ",
            "game.exe.exe/abc",
            "game*.exe",
            "a?.exe",
            "C:\\Games\\game.exe",
            "a:b.exe",
            "../game.exe",
            "game.exe\n",
            "game\0.exe",
            "game\u{202e}.exe",
        ] {
            assert!(!valid_exe(name), "{name}");
        }
    }

    #[test]
    fn windows_preserves_controls() {
        for name in [
            "Explorer.exe",
            "dwm.exe",
            "TaskMgr.exe",
            "SystemSettings.exe",
            "WindowsTerminal.exe",
            "Chrome.EXE",
            "pwsh.exe",
            "msedge.exe",
            "Firefox.exe",
            "Tempo-Windows-x64.exe",
            "TouchGrass-Windows-x64.exe",
            "tempo.exe",
        ] {
            assert!(!valid_exe(name), "{name}");
        }
    }

    #[test]
    fn mac_requires_a_bundle_identifier() {
        for name in [
            "com.hnc.Discord",
            "org.tdesktop.Telegram",
            "org.example.game-2",
        ] {
            assert!(valid_bundle(name), "{name}");
        }
        for name in [
            "",
            "discord",
            ".app",
            "-x.app",
            "a..b",
            "game.exe",
            "com.example.*",
            "com.game/dir",
            "com.game\n",
            "com.app;id",
        ] {
            assert!(!valid_bundle(name), "{name}");
        }
    }

    #[test]
    fn mac_preserves_controls() {
        for name in [
            "com.apple.finder",
            "com.Apple.systempreferences",
            "com.apple.Terminal",
            "com.google.Chrome",
            "com.microsoft.edgemac",
            "org.mozilla.firefox",
            "com.googlecode.iterm2",
            "dev.tempo.app",
        ] {
            assert!(!valid_bundle(name), "{name}");
        }
    }
}

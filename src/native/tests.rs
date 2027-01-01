use super::*;
use crate::server::{self, Server};

const VIEWPORT: (f32, f32) = (960., 680.);

// Drive the same hit-testing and event path as the platform renderers. Only
// scroll when the control is outside the visible part of the right-hand pane.
fn click(ui: &mut Ui, action: A) {
    for _ in 0..2 {
        ui.frame(VIEWPORT.0, VIEWPORT.1);
        let (index, (rect, _)) = ui
            .hits
            .iter()
            .enumerate()
            .find(|(_, (_, a))| *a == action)
            .unwrap_or_else(|| panic!("missing {action:?} on {:?}", ui.page));
        let x = rect.x + rect.w / 2.;
        let y = rect.y + rect.h / 2.;
        if index >= ui.fixed_hits && !ui.view.contains(x, y) {
            ui.event(Event::Scroll(y - ui.view.y - ui.view.h / 2.));
            continue;
        }
        ui.event(Event::Move(x, y));
        assert_eq!(ui.hit(), Some(action));
        ui.event(Event::Down(x, y));
        ui.event(Event::Up(x, y));
        return;
    }
    panic!("cannot reach {action:?}");
}

fn check_expand_hover(ui: &mut Ui) -> f32 {
    let area = |ui: &Ui| {
        let mut hits = ui.hits.iter().filter(|(_, action)| *action == A::Expand);
        let rect = hits.next().expect("missing Apps & sites row").0;
        assert!(
            hits.next().is_none(),
            "the row must be one continuous target"
        );
        rect
    };
    let highlighted = |frame: &[Draw], target: Rect| {
        frame.iter().any(
            |d| matches!(d, Draw::Fill(rect, radius, 0x222725) if *rect == target && *radius > 0.),
        )
    };
    ui.frame(VIEWPORT.0, VIEWPORT.1);
    let row = area(ui);
    for fraction in [0.25, 0.8] {
        let target = area(ui);
        ui.event(Event::Move(
            target.x + target.w / 2.,
            target.y + target.h * fraction,
        ));
        let frame = ui.frame(VIEWPORT.0, VIEWPORT.1);
        assert_eq!(ui.hit(), Some(A::Expand));
        assert!(highlighted(&frame, area(ui)), "partial hover at {fraction}");
        ui.event(Event::Leave);
        let frame = ui.frame(VIEWPORT.0, VIEWPORT.1);
        assert!(!ui.pointer());
        assert!(!highlighted(&frame, area(ui)));
        let ring = area(ui).inset(-2.);
        assert!(
            !frame
                .iter()
                .any(|d| matches!(d, Draw::Fill(rect, _, paint::MINT) if *rect == ring))
        );
    }
    row.h
}

async fn settle(ui: &mut Ui) {
    tokio::time::timeout(Duration::from_secs(5), async {
        loop {
            ui.event(Event::Tick);
            if ui.pending == 0 {
                break;
            }
            tokio::task::yield_now().await;
        }
    })
    .await
    .expect("desktop replies did not arrive");
    assert!(!ui.offline);
    assert_ne!(ui.notice.map(|(key, _)| key), Some("notSaved"));
}

fn enter(ui: &mut Ui, text: &str) {
    assert_eq!(ui.focus, Some(A::Input));
    ui.event(Event::Key(Key::SelectAll));
    ui.event(Event::Text(text.into()));
    ui.event(Event::Key(Key::Enter));
}

// The process has one native host. Neither the application watchers nor any
// network listeners are started. Language changes stay in this test's UI.
#[tokio::test]
async fn desktop_controls_share_a_temporary_host_across_windows() {
    let profile = tempfile::tempdir().unwrap();
    server::native::init(Server::load(profile.path().into()).unwrap());
    let mut ui = Ui::from_config("en", false, json!({}));
    settle(&mut ui).await;

    #[cfg(windows)]
    {
        use crate::windows_update::{Action, Status, Version};
        let version: Version = serde_json::from_value(json!([3, 1, 4])).unwrap();
        let previous = ui.update;
        assert!(ui.daily_updates);
        for lang in 0..LANGS.len() {
            ui.lang = lang;
            ui.update = Status::Available(version, true);
            click(&mut ui, A::ShowUpdate);
            assert_eq!(ui.page, Page::Settings);
            for installed in [false, true] {
                ui.update = Status::Available(version, installed);
                let frame = ui.frame(640., 440.);
                assert!(
                    frame
                        .iter()
                        .any(|d| matches!(d, Draw::Text(_, text, ..) if text.ends_with("3.1.4")))
                );
                assert!(
                    !frame
                        .iter()
                        .any(|d| matches!(d, Draw::Text(_, text, ..) if text == "?"))
                );
                assert!(
                    ui.hits
                        .iter()
                        .any(|(_, a)| *a == A::Update(Action::Download(version, installed)))
                );
                assert!(ui.hits.iter().any(|(_, a)| *a == A::DailyUpdates));
            }
            click(&mut ui, A::Back);
        }
        ui.update = previous;
        ui.lang = 0;
    }

    let collapsed_height = check_expand_hover(&mut ui);
    for _ in 0..ui.hits.len() {
        ui.event(Event::Key(Key::Tab));
        if ui.focus == Some(A::Expand) {
            break;
        }
    }
    assert_eq!(ui.focus, Some(A::Expand));
    let frame = ui.frame(VIEWPORT.0, VIEWPORT.1);
    let ring = ui
        .hits
        .iter()
        .find(|(_, a)| *a == A::Expand)
        .unwrap()
        .0
        .inset(-2.);
    assert!(
        frame
            .iter()
            .any(|d| matches!(d, Draw::Fill(rect, _, paint::MINT) if *rect == ring))
    );
    click(&mut ui, A::Expand);
    assert!(ui.expanded);
    assert!(check_expand_hover(&mut ui) < collapsed_height);
    click(&mut ui, A::Expand);
    assert!(!ui.expanded);

    click(&mut ui, A::Go(Page::Limit));
    assert_eq!(ui.page, Page::Limit);
    for (lang, title) in [
        "Daily limit",
        "Лимит на день",
        "Límite diario",
        "Tageslimit",
    ]
    .into_iter()
    .enumerate()
    {
        ui.lang = lang;
        let frame = ui.frame(640., 440.);
        assert!(
            frame
                .iter()
                .any(|d| matches!(d, Draw::Text(_, text, ..) if text == title))
        );
    }
    ui.lang = 0;
    enter(&mut ui, "1441");
    assert_eq!(ui.page, Page::Limit);
    assert_eq!(ui.notice.map(|(key, _)| key), Some("invalidMinutes"));
    enter(&mut ui, "45");
    settle(&mut ui).await;
    assert_eq!(ui.page, Page::Home);
    assert_eq!(ui.state["limit_seconds"], 2700);
    for minutes in [5, 15, 30] {
        click(&mut ui, A::Pause(minutes));
        settle(&mut ui).await;
        assert!((minutes * 60 - 1..=minutes * 60).contains(&ui.pause_left()));
        click(&mut ui, A::Pause(0));
        settle(&mut ui).await;
        assert!(!ui.paused());
    }
    for w in [640., 960., 1280.] {
        ui.frame(w, 500.);
        let presets = ui
            .hits
            .iter()
            .filter(|(_, a)| matches!(a, A::Pause(_)))
            .map(|(r, _)| *r)
            .collect::<Vec<_>>();
        assert_eq!(presets.len(), 4);
        assert!(presets.iter().all(|r| r.w >= 42. && r.h >= 42.));
        assert!(presets.windows(2).all(|p| p[0].x + p[0].w < p[1].x));
        assert!(presets[3].x + presets[3].w < w);
    }
    click(&mut ui, A::Pause(PAUSE_INDEFINITELY));
    settle(&mut ui).await;
    assert!(ui.paused());
    assert_eq!(ui.pause_left(), 0);
    let frame = ui.frame(VIEWPORT.0, VIEWPORT.1);
    for label in ["∞", ui.tr("untilResume"), ui.tr("resume")] {
        assert!(
            frame
                .iter()
                .any(|d| matches!(d, Draw::Text(_, text, ..) if text == label))
        );
    }
    click(&mut ui, A::Pause(0));
    settle(&mut ui).await;
    assert!(!ui.paused());
    assert_eq!(ui.state["limit_seconds"], 2700);

    click(&mut ui, A::Expand);
    click(&mut ui, A::Service("youtube".into()));
    click(&mut ui, A::App("youtube".into(), 0));
    settle(&mut ui).await;
    click(&mut ui, A::Clip("youtube".into(), 2));
    settle(&mut ui).await;
    assert_eq!(ui.state["rules"]["youtube"], "off");
    assert_eq!(ui.state["rules"]["block_shorts"], true);
    click(&mut ui, A::App("youtube".into(), 1));
    settle(&mut ui).await;
    assert_eq!(ui.modes("youtube"), (1, 2));
    click(&mut ui, A::Own("youtube".into(), true));
    settle(&mut ui).await;
    enter(&mut ui, "23");
    settle(&mut ui).await;
    assert_eq!(ui.state["app_timers"]["youtube"]["remaining_seconds"], 1380);

    let app = if cfg!(windows) {
        "example-player.exe"
    } else {
        "org.example.player"
    };
    click(&mut ui, A::Service("youtube".into()));
    click(&mut ui, A::Input);
    enter(&mut ui, app);
    settle(&mut ui).await;
    assert_eq!(ui.desktop["apps"], json!([app]));
    click(&mut ui, A::Own(app.into(), true));
    settle(&mut ui).await;
    enter(&mut ui, "7");
    settle(&mut ui).await;
    assert_eq!(ui.desktop["app_timers"][app]["limit_seconds"], 420);
    assert!(ui.state["app_timers"].get(app).is_none());
    drop(ui);

    // Reopen via the extension's limit shortcut. Read actual host values
    // instead of relying on the previous window's optimistic selections.
    let mut ui = Ui::from_config("ru", true, json!({}));
    settle(&mut ui).await;
    assert_eq!(ui.page, Page::Limit);
    assert_eq!(ui.field.value, "45");
    assert_eq!(ui.modes("youtube"), (1, 2));
    assert_eq!(ui.custom("youtube"), Some(1380));
    assert_eq!(ui.custom(app), Some(420));
    ui.event(Event::Key(Key::Escape));
    click(&mut ui, A::Expand);
    click(&mut ui, A::Service(app.into()));
    click(&mut ui, A::App(app.into(), 2));
    settle(&mut ui).await;
    assert_eq!(ui.desktop["blocked_apps"], json!([app]));
    assert_eq!(ui.custom(app), None);
    click(&mut ui, A::Remove(app.into()));
    settle(&mut ui).await;
    assert!(ui.pc_apps().is_empty());
    assert!(!profile.path().join("appearance.json").exists());
}

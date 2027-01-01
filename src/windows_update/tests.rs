use super::*;
use ring::{
    rand::SystemRandom,
    signature::{Ed25519KeyPair, KeyPair},
};

#[test]
fn only_complete_versioned_releases_can_win() {
    let release = |tag: &str| Release {
        tag_name: tag.into(),
        draft: false,
        assets: vec![
            Asset {
                name: SETUP.into(),
                size: 1_000_000,
                state: "uploaded".into(),
            },
            Asset {
                name: SIGNATURE.into(),
                size: 64,
                state: "uploaded".into(),
            },
        ],
    };
    let mut unsigned = release("v99.0.0-preview");
    unsigned.assets.pop();
    let mut draft = release("v98.0.0-preview");
    draft.draft = true;
    let versions = vec![
        release("build-12-5"),
        draft,
        unsigned,
        release("v1.10.0-preview"),
        release("v1.9.9-preview"),
        release("v1.20.03-preview"),
        release("v999.0.0-preview/extra"),
        release("v2.0.0"),
        release("v2.0.0-preview;calc"),
        release("v+4.0.0-preview"),
    ];
    assert_eq!(latest(versions), Some(Version(1, 10, 0)));
}

#[test]
fn cache_expires_after_one_day_and_rejects_replayed_versions() {
    let mut check = Check {
        time: 200,
        latest: Some(Version::current()),
        failed: false,
    };
    assert_eq!(check.status(), Status::Current);
    check.latest = Some(Version(0, 0, 1));
    assert_eq!(check.status(), Status::Current);
    assert_eq!(check.delay(100), Duration::ZERO);
    assert_eq!(check.delay(200 + DAY - 1), Duration::from_secs(1));
    assert_eq!(check.delay(200 + DAY), Duration::ZERO);
    check.failed = true;
    let restored: Check = serde_json::from_slice(&serde_json::to_vec(&check).unwrap()).unwrap();
    assert_eq!(restored.status(), Status::CheckFailed);
    assert_eq!(restored.status().action(), Some(Action::Check));
    assert!(!restored.delay(500).is_zero());
}

#[test]
fn signature_covers_the_exact_name_tag_and_bytes() {
    let pair = Ed25519KeyPair::generate_pkcs8(&SystemRandom::new()).unwrap();
    let signer = Ed25519KeyPair::from_pkcs8(pair.as_ref()).unwrap();
    let public = signer.public_key().as_ref().try_into().unwrap();
    let signed = signer.sign(b"TouchGrass-Windows-Setup.zip\nv1.2.3-preview\nzip");
    let signature = signed.as_ref();
    let v = Version(1, 2, 3);
    assert!(verified(v, b"zip", signature, public));
    assert!(!verified(Version(1, 2, 4), b"zip", signature, public));
    assert!(!verified(v, b"other", signature, public));
    assert!(!verified(v, b"zip", signature, &KEY));
    assert!(!verified(v, b"zip", &signature[..63], public));
}

#[test]
#[ignore = "requires locally signed 0.9.0 release fixture"]
fn signed_setup_stages_in_an_isolated_portable_folder() {
    let v = Version(0, 9, 0);
    let dir = Path::new("dist/v090release");
    let zip = fs::read(dir.join(SETUP)).unwrap();
    let sig = fs::read(dir.join(SIGNATURE)).unwrap();
    assert!(verified(v, &zip, &sig, &KEY));
    assert!(!verified(Version::current(), &zip, &sig, &KEY));
    let temp = tempfile::tempdir().unwrap();
    let staged = stage(v, false, temp.path(), "", &zip).unwrap().unwrap();
    assert_eq!(
        fs::read(staged.join("TouchGrass-Windows-x64.exe")).unwrap(),
        fs::read(dir.join("TouchGrass-Windows-x64.exe")).unwrap()
    );
    assert!(stage(Version::current(), false, temp.path(), "", &zip).is_err());
}

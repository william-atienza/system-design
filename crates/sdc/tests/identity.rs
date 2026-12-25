//! Schema 1.2 (P0-83; batch 13 ruling 10), 1.3 and 1.4 (P1-279) are opt-in: a lesson changes only when
//! it declares the version.
//! This test builds the repository with `sdc build` and compares every output file, byte for
//! byte by digest, with the output that the last lesson change recorded
//! (`fixtures/lesson-build-digests.txt`). The goldens prove the traces on their own; this proves
//! `lesson.json` too.
#![forbid(unsafe_code)]
#![expect(
    clippy::unwrap_used,
    reason = "test helpers outside #[test] functions; a broken fixture should fail loudly"
)]

use std::path::{Path, PathBuf};
use std::process::Command;

fn repo() -> PathBuf {
    Path::new(env!("CARGO_MANIFEST_DIR")).join("../..")
}

/// FNV-1a, 64 bits: enough to tell two builds apart, and no new dependency.
fn fnv1a(bytes: &[u8]) -> u64 {
    bytes.iter().fold(0xcbf2_9ce4_8422_2325_u64, |h, b| {
        (h ^ u64::from(*b)).wrapping_mul(0x0100_0000_01b3)
    })
}

fn files(dir: &Path, base: &Path, out: &mut Vec<String>) {
    for e in std::fs::read_dir(dir).unwrap() {
        let p = e.unwrap().path();
        if p.is_dir() {
            files(&p, base, out);
        } else {
            let bytes = std::fs::read(&p).unwrap();
            let rel = p.strip_prefix(base).unwrap().to_string_lossy().into_owned();
            out.push(format!("{:016x} {:6} {rel}", fnv1a(&bytes), bytes.len()));
        }
    }
}

#[test]
fn every_lesson_builds_byte_identical_to_its_pinned_digest() {
    let out = Path::new(env!("CARGO_TARGET_TMPDIR")).join("identity-build");
    let _ = std::fs::remove_dir_all(&out);
    let run = Command::new(env!("CARGO_BIN_EXE_sdc"))
        .args(["build", "--root"])
        .arg(repo())
        .arg("--out")
        .arg(&out)
        .output()
        .unwrap();
    assert!(
        run.status.success(),
        "sdc build failed:\n{}",
        String::from_utf8_lossy(&run.stdout)
    );
    let mut got = Vec::new();
    files(&out, &out, &mut got);
    // The cloud files (ADR-017) are made from `lesson.json`, `lessons/clouds.toml` and the day, so
    // they have no pinned digest. `tests/clouds.rs` tests them.
    got.retain(|l| {
        !["/aws.json", "/azure.json", "/gcp.json"]
            .iter()
            .any(|c| l.ends_with(c))
    });
    got.sort_by(|a, b| a.get(24..).cmp(&b.get(24..)));
    let pinned = std::fs::read_to_string(
        Path::new(env!("CARGO_MANIFEST_DIR")).join("tests/fixtures/lesson-build-digests.txt"),
    )
    .unwrap();
    // The pinned lines are compared as a set with one order: a lesson can add its lines at any
    // place in the file, so two open pull requests do not change the same lines.
    let mut want: Vec<&str> = pinned.lines().filter(|l| !l.starts_with('#')).collect();
    want.sort_by(|a, b| a.get(24..).cmp(&b.get(24..)));
    assert_eq!(
        got, want,
        "sdc build output differs from the pinned digests: a lesson that did not change on purpose must compile to the same bytes"
    );
}

#[test]
fn the_digest_is_fnv1a_64() {
    // The reference values of the FNV-1a 64 test suite.
    assert_eq!(fnv1a(b""), 0xcbf2_9ce4_8422_2325);
    assert_eq!(fnv1a(b"a"), 0xaf63_dc4c_8601_ec8c);
    assert_eq!(fnv1a(b"foobar"), 0x8594_4171_f739_67e8);
}

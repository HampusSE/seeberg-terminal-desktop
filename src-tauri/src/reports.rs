use serde_json::{json, Value};
use std::fs::{self, OpenOptions};
use std::io::Write;
use std::path::{Path, PathBuf};

const DIRECTORY: &str = "Rapporter";
const INVALID: &str = "Rapportens innehåll kunde inte bekräftas.";
const ACCESS: &str = "Kunde inte öppna den lokala rapportmappen.";

// The browser supplies a run and a day only. Do not accept a path, filename,
// extension or document from the frontend. Never replace a previous export.
fn directory(path: &Path) -> bool {
    let Ok(meta) = fs::symlink_metadata(path) else {
        return false;
    };
    if !meta.is_dir() || meta.is_symlink() {
        return false;
    }
    #[cfg(windows)]
    {
        use std::os::windows::fs::MetadataExt;
        // Reparse points include NTFS junctions as well as symlinks.
        if meta.file_attributes() & 0x400 != 0 {
            return false;
        }
    }
    true
}
pub fn folder(root: &Path, create: bool) -> Result<PathBuf, String> {
    if !root.is_absolute() || !directory(root) {
        return Err(ACCESS.into());
    }
    let path = root.join(DIRECTORY);
    if create {
        if let Err(e) = fs::create_dir(&path) {
            if e.kind() != std::io::ErrorKind::AlreadyExists {
                return Err(ACCESS.into());
            }
        }
    }
    if !directory(&path) {
        return Err(ACCESS.into());
    }
    Ok(path)
}
pub fn save(root: &Path, request: &Value, report: &Value) -> Result<Value, String> {
    let day = report["day"].as_str().ok_or(INVALID)?;
    let run = report["run"].as_u64().ok_or(INVALID)?;
    let stamp = report["stamp"].as_str().ok_or(INVALID)?;
    let body = report["html"].as_str().ok_or(INVALID)?;
    if request != &json!({"day":day,"run":run})
        || run == 0
        || day.len() != 10
        || !day.bytes().enumerate().all(|(i, b)| {
            if i == 4 || i == 7 {
                b == b'-'
            } else {
                b.is_ascii_digit()
            }
        })
        || stamp.len() != 14
        || !stamp.bytes().all(|b| b.is_ascii_digit())
        || !body.starts_with("<!DOCTYPE html>")
        || !body.ends_with("</html>")
        || !body.contains("default-src 'none'")
        || body.len() > 180000
        || body.to_ascii_lowercase().contains("<script")
        || !report["now"].is_u64()
        || !report["pending"].is_u64()
        || !report["done"].is_u64()
    {
        return Err(INVALID.into());
    }
    let dir = folder(root, true)?;
    let name = format!(
        "Seeberg {day} - prov {run} - {} {}.{}.{}.html",
        &stamp[..8],
        &stamp[8..10],
        &stamp[10..12],
        &stamp[12..]
    );
    let path = dir.join(&name);
    let mut options = OpenOptions::new();
    options.write(true).create_new(true);
    #[cfg(windows)]
    {
        use std::os::windows::fs::OpenOptionsExt;
        options.share_mode(0);
    }
    let mut file = options.open(&path).map_err(|e| {
        if e.kind() == std::io::ErrorKind::AlreadyExists {
            "Rapporten finns redan. Ingen fil ersattes."
        } else {
            "Kunde inte skapa rapportfilen."
        }
    })?;
    if file
        .write_all(body.as_bytes())
        .and_then(|_| file.sync_all())
        .is_err()
    {
        drop(file);
        let _ = fs::remove_file(path);
        return Err("Rapporten kunde inte sparas i sin helhet.".into());
    }
    Ok(json!({"name":name,"now":report["now"],"done":report["done"],"pending":report["pending"]}))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn report_destination_and_content_are_fixed() {
        let root = std::env::temp_dir().join(format!(
            "seeberg-report-{}-{}",
            std::process::id(),
            std::time::SystemTime::now()
                .duration_since(std::time::UNIX_EPOCH)
                .unwrap()
                .as_nanos()
        ));
        fs::create_dir(&root).unwrap();
        let args = json!({"run":2,"day":"2026-12-30"});
        let doc = json!({"run":2,"day":"2026-12-30","stamp":"20261230172300","now":123,
        "pending":5,"done":28,"html":"<!DOCTYPE html><html>default-src 'none'</html>"});
        assert!(folder(&root, false).is_err());
        assert!(save(
            &root,
            &json!({"run":2,"day":"2026-12-30","path":"test"}),
            &doc
        )
        .is_err());
        for (k, v) in [
            ("stamp", "20261230../xxx"),
            ("day", "2026-12-31"),
            (
                "html",
                "<!DOCTYPE html><html>default-src 'none'<SCRIPT></html>",
            ),
        ] {
            let mut bad = doc.clone();
            bad[k] = json!(v);
            assert!(save(&root, &args, &bad).is_err());
        }
        assert!(!root.join(DIRECTORY).exists());
        let meta = save(&root, &args, &doc).unwrap();
        let target = folder(&root, false)
            .unwrap()
            .join(meta["name"].as_str().unwrap());
        assert_eq!(target.parent().unwrap(), root.join(DIRECTORY));
        assert_eq!(target.extension().unwrap(), "html");
        assert!(meta.get("html").is_none());
        assert!(save(&root, &args, &doc).is_err());
        assert_eq!(
            fs::read_to_string(&target).unwrap(),
            doc["html"].as_str().unwrap()
        );
        fs::remove_file(target).unwrap();
        fs::remove_dir(root.join(DIRECTORY)).unwrap();
        fs::remove_dir(root).unwrap();
    }
}

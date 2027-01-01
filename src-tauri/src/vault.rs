// Endast underprocessens privata kanal. Inga Tauri-kommandon eller filnamn från vyn.
use serde_json::{json, Value};
use windows::core::PCWSTR;
use windows::Win32::{
    Foundation::{LocalFree, HLOCAL},
    Security::Cryptography::{
        CryptProtectData, CryptUnprotectData, CRYPTPROTECT_UI_FORBIDDEN, CRYPT_INTEGER_BLOB,
    },
};

fn transform(mut input: Vec<u8>, protect: bool) -> Option<Vec<u8>> {
    if input.is_empty() || input.len() > 24576 {
        return None;
    }
    let mut purpose = b"Seeberg Terminal / ChatGPT / v1".to_vec();
    let context = CRYPT_INTEGER_BLOB {
        cbData: purpose.len() as u32,
        pbData: purpose.as_mut_ptr(),
    };
    let src = CRYPT_INTEGER_BLOB {
        cbData: input.len() as u32,
        pbData: input.as_mut_ptr(),
    };
    let mut out = CRYPT_INTEGER_BLOB::default();
    // DPAPI allokerar utdata med LocalAlloc. Båda indata lever under hela anropet.
    unsafe {
        let result = if protect {
            CryptProtectData(
                &src,
                PCWSTR::null(),
                Some(&context),
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        } else {
            CryptUnprotectData(
                &src,
                None,
                Some(&context),
                None,
                None,
                CRYPTPROTECT_UI_FORBIDDEN,
                &mut out,
            )
        };
        input.fill(0);
        result.ok()?;
        if out.pbData.is_null() {
            return None;
        }
        let data = std::slice::from_raw_parts_mut(out.pbData, out.cbData as usize);
        let value = data.to_vec();
        data.fill(0);
        let _ = LocalFree(Some(HLOCAL(out.pbData.cast())));
        Some(value)
    }
}
pub fn reply(msg: &mut Value) -> String {
    let protect = msg["cmd"] == "seal-ai";
    let bytes = serde_json::from_value::<Vec<u8>>(msg["bytes"].take()).ok();
    let value = bytes.and_then(|v| transform(v, protect));
    json!({"bank":msg["bank"],"ok":value.is_some(),"value":value}).to_string()
}
#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn protected_roundtrip() {
        let sample = b"fiktivt lokalt prov".to_vec();
        let encrypted = transform(sample.clone(), true).unwrap();
        assert_ne!(sample, encrypted);
        assert_eq!(transform(encrypted, false), Some(sample));
        assert!(transform(vec![], true).is_none());
    }
}

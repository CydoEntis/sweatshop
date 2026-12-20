//! Pictures the boss attaches to an order: checked, then read for the foreman or a thumbnail.

use std::path::{Path, PathBuf};

const MAX_IMAGES: usize = 6;
/// Both providers refuse much bigger pictures, so they are refused here with a clear reason.
const MAX_IMAGE_BYTES: u64 = 5 * 1024 * 1024;

/// The media type for a picture file, from its extension.
fn media_type(path: &Path) -> Option<&'static str> {
    let ext = path.extension()?.to_str()?.to_ascii_lowercase();
    Some(match ext.as_str() {
        "png" => "image/png",
        "jpg" | "jpeg" => "image/jpeg",
        "gif" => "image/gif",
        "webp" => "image/webp",
        _ => return None,
    })
}

/// A picture the order may carry: a real file of a known type and a sensible size.
pub struct Image {
    pub path: PathBuf,
    pub media_type: &'static str,
}

pub fn check(paths: &[String]) -> Result<Vec<Image>, String> {
    if paths.len() > MAX_IMAGES {
        return Err(format!("an order takes at most {MAX_IMAGES} pictures"));
    }
    paths
        .iter()
        .map(|p| {
            let path = Path::new(p)
                .canonicalize()
                .map_err(|e| format!("can't open the picture {p}: {e}"))?;
            let media_type =
                media_type(&path).ok_or_else(|| format!("{p} isn't a PNG, JPEG, GIF or WebP"))?;
            let meta = std::fs::metadata(&path).map_err(|e| format!("can't read {p}: {e}"))?;
            if !meta.is_file() {
                return Err(format!("{p} isn't a file"));
            }
            if meta.len() > MAX_IMAGE_BYTES {
                return Err(format!("{p} is over 5 MB"));
            }
            Ok(Image { path, media_type })
        })
        .collect()
}

const ALPHABET: &[u8; 64] = b"ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/";

/// Standard base64 with padding: what a data URL and Claude's image blocks expect.
pub fn base64(bytes: &[u8]) -> String {
    let mut out = String::with_capacity(bytes.len().div_ceil(3) * 4);
    for chunk in bytes.chunks(3) {
        let b = [
            chunk[0],
            chunk.get(1).copied().unwrap_or(0),
            chunk.get(2).copied().unwrap_or(0),
        ];
        let n = (u32::from(b[0]) << 16) | (u32::from(b[1]) << 8) | u32::from(b[2]);
        for i in 0..4 {
            if i <= chunk.len() {
                out.push(ALPHABET[((n >> (18 - 6 * i)) & 63) as usize] as char);
            } else {
                out.push('=');
            }
        }
    }
    out
}

pub fn read_base64(image: &Image) -> Result<String, String> {
    let bytes = std::fs::read(&image.path)
        .map_err(|e| format!("can't read {}: {e}", image.path.display()))?;
    Ok(base64(&bytes))
}

/// A thumbnail for the message box: the picture itself as a data URL.
#[tauri::command]
pub async fn image_preview(path: String) -> Result<String, String> {
    let images = check(std::slice::from_ref(&path))?;
    let image = images.first().ok_or("no picture")?;
    Ok(format!(
        "data:{};base64,{}",
        image.media_type,
        read_base64(image)?
    ))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn base64_matches_the_standard() {
        assert_eq!(base64(b""), "");
        assert_eq!(base64(b"f"), "Zg==");
        assert_eq!(base64(b"fo"), "Zm8=");
        assert_eq!(base64(b"foo"), "Zm9v");
        assert_eq!(base64(b"foobar"), "Zm9vYmFy");
    }

    #[test]
    fn only_picture_types_are_taken() {
        assert_eq!(media_type(Path::new("a/b.PNG")), Some("image/png"));
        assert_eq!(media_type(Path::new("shot.jpeg")), Some("image/jpeg"));
        assert_eq!(media_type(Path::new("notes.txt")), None);
        assert_eq!(media_type(Path::new("noext")), None);
    }

    #[test]
    fn too_many_pictures_are_refused() {
        let many: Vec<String> = (0..7).map(|i| format!("{i}.png")).collect();
        assert!(check(&many).is_err());
    }
}

use crate::asset_library::{self, AssetLibrary, AssetLibraryRoot};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
};
use tauri::{AppHandle, Manager};

fn executable() -> Option<PathBuf> {
    let path = PathBuf::from(std::env::var_os("BD2_MODDER_EXE")?);
    (path.is_absolute() && path.file_name()?.to_str()? == "BDModder.exe" && path.is_file())
        .then_some(path)
}

#[tauri::command]
pub fn is_modder_available() -> bool {
    executable().is_some()
}

fn name(value: &str) -> Result<&str, String> {
    if value.is_empty() || value == "." || value == ".."
        || value.chars().any(|c| c.is_control() || "/\\:<>|\"?*#".contains(c))
        || value.ends_with([' ', '.']) {
        return Err(format!("Invalid Spine asset name: {value}"));
    }
    Ok(value)
}

fn atlas_pages(bytes: &[u8]) -> Result<Vec<&str>, String> {
    let atlas = std::str::from_utf8(bytes).map_err(|error| error.to_string())?;
    let pages = atlas.trim_start_matches('\u{feff}').lines()
        .map(str::trim)
        .filter(|line| line.to_ascii_lowercase().ends_with(".png"))
        .map(name)
        .collect::<Result<Vec<_>, _>>()?;
    if pages.is_empty() || pages.len() > 128 {
        return Err("The Spine atlas does not contain a supported set of PNG pages.".into());
    }
    Ok(pages)
}

fn clean_path(path: PathBuf) -> PathBuf {
    #[cfg(windows)]
    if let Some(value) = path.to_str() {
        if let Some(stripped) = value.strip_prefix(r"\\?\") {
            if !stripped.starts_with(r"UNC\") {
                return PathBuf::from(stripped);
            }
        }
    }
    path
}

fn resolve_local_directory(folder: &str, skeleton: &str, atlas: &str) -> Result<PathBuf, String> {
    let directory = fs::canonicalize(folder).map_err(|error| error.to_string())?;
    let skeleton = name(skeleton)?;
    let atlas = name(atlas)?;
    if !directory.join(skeleton).is_file() || !directory.join(atlas).is_file() {
        return Err("Missing Spine skeleton or atlas in the selected folder.".into());
    }
    Ok(clean_path(directory))
}

fn official_file(path: &str) -> Result<(&str, &str), String> {
    let (directory, file) = path.rsplit_once('/').ok_or("Missing Spine asset directory")?;
    if !(directory.starts_with("spine/") || directory.starts_with("spine-4.2/")) {
        return Err("Only official Spine library assets can be opened.".into());
    }
    for part in directory.split('/') {
        name(part)?;
    }
    Ok((directory, name(file)?))
}

async fn download_asset(root: &AssetLibraryRoot, directory: &str, file: &str) -> Result<Vec<u8>, String> {
    let encoded = utf8_percent_encode(file, NON_ALPHANUMERIC);
    let response = asset_library::serve(Some(root.to_owned()), format!("{directory}/{encoded}")).await;
    if !response.status().is_success() {
        return Err(format!("Could not read Spine asset {file} (HTTP {}).", response.status()));
    }
    Ok(response.into_body())
}

fn resolve_official_directory(root: &Path, directory: &str) -> Result<PathBuf, String> {
    let root_canonical = fs::canonicalize(root).map_err(|error| error.to_string())?;
    let target = fs::canonicalize(root_canonical.join(directory)).map_err(|error| error.to_string())?;
    if !target.starts_with(&root_canonical) || !target.is_dir() {
        return Err("Asset folder is outside the selected library.".into());
    }
    Ok(clean_path(target))
}

#[tauri::command]
pub async fn open_in_modder(
    app: AppHandle,
    folder: Option<String>,
    skeleton: String,
    atlas: String,
    animation: Option<String>,
) -> Result<(), String> {
    let exe = executable().ok_or("BD Modder is not installed. Open Mod Loader in BD2ModManager to install it.")?;
    let project = if let Some(folder) = folder {
        resolve_local_directory(&folder, &skeleton, &atlas)?
    } else {
        let (directory, skeleton) = official_file(&skeleton)?;
        let (atlas_directory, atlas) = official_file(&atlas)?;
        if directory != atlas_directory {
            return Err("The skeleton and atlas are in different folders.".into());
        }
        let root = if let Some(root) = app.state::<AssetLibrary>().selection() {
            root
        } else {
            AssetLibraryRoot {
                path: app.path().app_cache_dir().map_err(|error| error.to_string())?.join("modder-sources"),
                shared: false,
            }
        };
        fs::create_dir_all(&root.path).map_err(|error| error.to_string())?;
        let atlas_bytes = download_asset(&root, directory, atlas).await?;
        let pages = atlas_pages(&atlas_bytes)?;
        let _ = download_asset(&root, directory, skeleton).await?;
        for page in pages {
            let _ = download_asset(&root, directory, page).await?;
        }
        resolve_official_directory(&root.path, directory)?
    };
    let mut command = Command::new(exe);
    command.arg("--open").arg(project);
    if let Some(animation) = animation.filter(|name| !name.is_empty()) {
        command.arg("--animation").arg(animation);
    }
    command.spawn().map_err(|error| error.to_string())?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn resolves_local_and_official_directories_in_place() {
        let root = std::env::temp_dir().join(format!("bd2-modder-test-{}", std::process::id()));
        let local = root.join("local_mod");
        let official_dir = root.join("library").join("spine-4.2/illust/illust_dating/illust_dating23_1");
        fs::create_dir_all(&local).unwrap();
        fs::create_dir_all(&official_dir).unwrap();
        fs::write(local.join("char.skel"), b"skel").unwrap();
        fs::write(local.join("char.atlas"), b"atlas").unwrap();

        let resolved_local = resolve_local_directory(local.to_str().unwrap(), "char.skel", "char.atlas").unwrap();
        assert_eq!(resolved_local, clean_path(fs::canonicalize(&local).unwrap()));
        assert!(resolve_local_directory(local.to_str().unwrap(), "missing.skel", "char.atlas").is_err());

        let (dir, skel) = official_file("spine-4.2/illust/illust_dating/illust_dating23_1/illust_dating23_1.skel").unwrap();
        assert_eq!(dir, "spine-4.2/illust/illust_dating/illust_dating23_1");
        assert_eq!(skel, "illust_dating23_1.skel");
        let resolved_official = resolve_official_directory(&root.join("library"), dir).unwrap();
        assert_eq!(resolved_official, clean_path(fs::canonicalize(&official_dir).unwrap()));

        fs::remove_dir_all(root).unwrap();
    }
}

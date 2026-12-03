use crate::asset_library::{self, AssetLibrary};
use percent_encoding::{utf8_percent_encode, NON_ALPHANUMERIC};
use std::{
    fs,
    path::{Path, PathBuf},
    process::Command,
    sync::atomic::{AtomicU64, Ordering},
    time::{SystemTime, UNIX_EPOCH},
};
use tauri::{AppHandle, Manager};

const MAX_ASSET: u64 = 64 * 1024 * 1024;
static EXPORT_ID: AtomicU64 = AtomicU64::new(0);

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

fn read_asset(directory: &Path, file: &str) -> Result<Vec<u8>, String> {
    let path = directory.join(name(file)?);
    let metadata = fs::symlink_metadata(&path).map_err(|error| format!("{file}: {error}"))?;
    if !metadata.is_file() || metadata.len() > MAX_ASSET {
        return Err(format!("Unsupported Spine asset file: {file}"));
    }
    fs::read(path).map_err(|error| format!("{file}: {error}"))
}

fn local_project(directory: &Path, skeleton: &str, atlas: &str) -> Result<bool, String> {
    let mut atlas_count = 0;
    let mut skeleton_count = 0;
    for entry in fs::read_dir(directory).map_err(|error| error.to_string())? {
        let path = entry.map_err(|error| error.to_string())?.path();
        match path.extension().and_then(|extension| extension.to_str()) {
            Some(extension) if extension.eq_ignore_ascii_case("atlas") => atlas_count += 1,
            Some(extension) if extension.eq_ignore_ascii_case("skel") => skeleton_count += 1,
            _ => {}
        }
    }
    Ok(atlas_count == 1 && skeleton_count <= usize::from(skeleton.to_ascii_lowercase().ends_with(".skel"))
        && directory.join(skeleton).is_file() && directory.join(atlas).is_file())
}

fn official_file(path: &str) -> Result<(&str, &str), String> {
    let (directory, file) = path.rsplit_once('/').ok_or("Missing Spine asset directory")?;
    if !(directory.starts_with("spine/") || directory.starts_with("spine-4.2/")) {
        return Err("Only official Spine library assets can be copied.".into());
    }
    for part in directory.split('/') {
        name(part)?;
    }
    Ok((directory, name(file)?))
}

async fn download_asset(root: &Path, directory: &str, file: &str) -> Result<Vec<u8>, String> {
    let encoded = utf8_percent_encode(file, NON_ALPHANUMERIC);
    let response = asset_library::serve(Some(root.to_owned()), format!("{directory}/{encoded}")).await;
    if !response.status().is_success() {
        return Err(format!("Could not read Spine asset {file} (HTTP {}).", response.status()));
    }
    Ok(response.into_body())
}

fn edit_copy(app: &AppHandle, skeleton: &str) -> Result<PathBuf, String> {
    let root = app.path().app_local_data_dir().map_err(|error| error.to_string())?.join("modder-projects");
    let now = SystemTime::now().duration_since(UNIX_EPOCH).map_err(|error| error.to_string())?.as_millis();
    let id = EXPORT_ID.fetch_add(1, Ordering::Relaxed);
    let basename = Path::new(skeleton).file_stem().and_then(|name| name.to_str()).ok_or("Invalid skeleton name")?;
    let project = root.join(format!("{now}-{}-{id}", std::process::id())).join(basename);
    fs::create_dir_all(&project).map_err(|error| error.to_string())?;
    Ok(project)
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
        let directory = fs::canonicalize(folder).map_err(|error| error.to_string())?;
        let skeleton = name(&skeleton)?;
        let atlas = name(&atlas)?;
        if local_project(&directory, skeleton, atlas)? {
            directory
        } else {
            let atlas_bytes = read_asset(&directory, atlas)?;
            let pages = atlas_pages(&atlas_bytes)?;
            let project = edit_copy(&app, skeleton)?;
            fs::write(project.join(skeleton), read_asset(&directory, skeleton)?).map_err(|error| error.to_string())?;
            for page in pages {
                fs::write(project.join(page), read_asset(&directory, page)?).map_err(|error| error.to_string())?;
            }
            fs::write(project.join(atlas), atlas_bytes).map_err(|error| error.to_string())?;
            project
        }
    } else {
        let (directory, skeleton) = official_file(&skeleton)?;
        let (atlas_directory, atlas) = official_file(&atlas)?;
        if directory != atlas_directory {
            return Err("The skeleton and atlas are in different folders.".into());
        }
        let root = app.state::<AssetLibrary>().root().unwrap_or(
            app.path().app_cache_dir().map_err(|error| error.to_string())?.join("modder-sources"),
        );
        fs::create_dir_all(&root).map_err(|error| error.to_string())?;
        let atlas_bytes = download_asset(&root, directory, atlas).await?;
        let pages = atlas_pages(&atlas_bytes)?;
        let project = edit_copy(&app, skeleton)?;
        fs::write(project.join(skeleton), download_asset(&root, directory, skeleton).await?)
            .map_err(|error| error.to_string())?;
        for page in pages {
            let bytes = download_asset(&root, directory, page).await?;
            fs::write(project.join(page), bytes).map_err(|error| error.to_string())?;
        }
        fs::write(project.join(atlas), atlas_bytes).map_err(|error| error.to_string())?;
        project
    };
    let mut command = Command::new(exe);
    command.arg("--open").arg(project);
    if let Some(animation) = animation.filter(|name| !name.is_empty()) {
        command.arg("--animation").arg(animation);
    }
    command.spawn().map_err(|error| error.to_string())?;
    Ok(())
}

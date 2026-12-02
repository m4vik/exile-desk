use std::{path::Path, process::Child, sync::Mutex};

pub struct LocalMarket(Mutex<Option<Child>>);

impl LocalMarket {
    pub fn start(resource_dir: &Path, data_dir: &Path, host: &str) -> Self {
        let process = launch(resource_dir, data_dir, host).unwrap_or_else(|error| {
            eprintln!("Local market setup failed: {error}");
            None
        });
        Self(Mutex::new(process))
    }

    pub fn stop(&self) {
        if let Ok(mut process) = self.0.lock() {
            if let Some(mut child) = process.take() {
                let _ = child.kill();
                let _ = child.wait();
            }
        }
    }
}

#[cfg(windows)]
fn launch(resource_dir: &Path, data_dir: &Path, host: &str) -> std::io::Result<Option<Child>> {
    use std::{
        fs::File,
        net::{SocketAddr, TcpStream},
        os::windows::process::CommandExt,
        process::{Command, Stdio},
        time::Duration,
    };
    use windows_sys::Win32::System::Threading::CREATE_NO_WINDOW;

    let Ok(url) = tauri::Url::parse(host) else {
        return Ok(None);
    };
    if url.scheme() != "http" || !matches!(url.host_str(), Some("127.0.0.1" | "localhost")) {
        return Ok(None);
    }
    let Some(port) = url.port() else { return Ok(None) };
    let runtime = resource_dir.join("market-runtime");
    let node = runtime.join("node.exe");
    if !node.is_file() || !runtime.join("server/main.ts").is_file() {
        return Ok(None);
    }
    let address = SocketAddr::from(([127, 0, 0, 1], port));
    if TcpStream::connect_timeout(&address, Duration::from_millis(100)).is_ok() {
        return Ok(None);
    }
    let log = File::create(data_dir.join("market.log"))?;
    let child = Command::new(node)
        .arg("server/main.ts")
        .current_dir(runtime)
        .env("HOST", "127.0.0.1")
        .env("PORT", port.to_string())
        .env("DATA_DIR", data_dir.join("market-data"))
        .env_remove("MARKET_TOKEN")
        .env_remove("NODE_OPTIONS")
        .stdin(Stdio::null())
        .stdout(log.try_clone()?)
        .stderr(log)
        .creation_flags(CREATE_NO_WINDOW)
        .spawn()?;
    Ok(Some(child))
}

#[cfg(not(windows))]
fn launch(_: &Path, _: &Path, _: &str) -> std::io::Result<Option<Child>> {
    Ok(None)
}

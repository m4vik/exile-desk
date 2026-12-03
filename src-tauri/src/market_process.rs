#[cfg(windows)]
mod windows {
    use serde::{Deserialize, Serialize};
    use std::{
        fs::{self, File},
        io,
        net::{SocketAddr, TcpStream},
        os::windows::{
            io::{AsRawHandle, FromRawHandle, OwnedHandle},
            process::CommandExt,
        },
        path::Path,
        process::{Child, Command, Stdio},
        sync::Mutex,
        time::Duration,
    };
    use windows_sys::Win32::{
        Foundation::{FILETIME, HANDLE, WAIT_OBJECT_0},
        System::Threading::{
            GetProcessTimes, OpenProcess, TerminateProcess, WaitForSingleObject, CREATE_NO_WINDOW,
            PROCESS_QUERY_LIMITED_INFORMATION, PROCESS_SYNCHRONIZE, PROCESS_TERMINATE,
        },
    };

    #[derive(Serialize, Deserialize)]
    struct Receipt {
        pid: u32,
        started: u64,
    }

    enum Process {
        Child(Child),
        Existing(OwnedHandle),
    }

    impl Process {
        fn stop(&mut self) -> io::Result<()> {
            match self {
                Self::Child(child) => {
                    if child.try_wait()?.is_none() {
                        child.kill()?;
                        child.wait()?;
                    }
                }
                Self::Existing(process) => {
                    let handle = process.as_raw_handle();
                    if unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0 {
                        if unsafe { TerminateProcess(handle, 0) } == 0 {
                            return Err(io::Error::last_os_error());
                        }
                        if unsafe { WaitForSingleObject(handle, 5000) } != WAIT_OBJECT_0 {
                            return Err(io::Error::new(
                                io::ErrorKind::TimedOut,
                                "Сервер ещё завершает работу.",
                            ));
                        }
                    }
                }
            }
            Ok(())
        }
    }

    pub struct LocalMarket(Mutex<Option<Process>>);

    impl LocalMarket {
        pub fn start(resource_dir: &Path, data_dir: &Path, host: &str) -> Self {
            let process = launch(resource_dir, data_dir, host).unwrap_or_else(|error| {
                eprintln!("Local market setup failed: {error}");
                None
            });
            Self(Mutex::new(process))
        }

        pub fn stop(&self) -> Result<(), String> {
            let mut process = self.0.lock().map_err(|error| error.to_string())?;
            if let Some(active) = process.as_mut() {
                active.stop().map_err(|error| error.to_string())?;
            }
            process.take();
            Ok(())
        }
    }

    fn started(handle: HANDLE) -> io::Result<u64> {
        let [mut start, mut end, mut kernel, mut user] = [FILETIME::default(); 4];
        if unsafe { GetProcessTimes(handle, &mut start, &mut end, &mut kernel, &mut user) } == 0 {
            return Err(io::Error::last_os_error());
        }
        Ok((u64::from(start.dwHighDateTime) << 32) | u64::from(start.dwLowDateTime))
    }

    fn reconnect(receipt_path: &Path) -> Option<Process> {
        let receipt: Receipt = serde_json::from_slice(&fs::read(receipt_path).ok()?).ok()?;
        let handle = unsafe {
            OpenProcess(
                PROCESS_QUERY_LIMITED_INFORMATION | PROCESS_SYNCHRONIZE | PROCESS_TERMINATE,
                0,
                receipt.pid,
            )
        };
        if handle.is_null() {
            return None;
        }
        let process = unsafe { OwnedHandle::from_raw_handle(handle) };
        (started(handle).ok() == Some(receipt.started)
            && unsafe { WaitForSingleObject(handle, 0) } != WAIT_OBJECT_0)
            .then_some(Process::Existing(process))
    }

    fn launch(resource_dir: &Path, data_dir: &Path, host: &str) -> io::Result<Option<Process>> {
        let receipt_path = data_dir.join("market-process.json");
        if let Some(existing) = reconnect(&receipt_path) {
            return Ok(Some(existing));
        }
        let Ok(url) = tauri::Url::parse(host) else {
            return Ok(None);
        };
        if url.scheme() != "http" || !matches!(url.host_str(), Some("127.0.0.1" | "localhost")) {
            return Ok(None);
        }
        let Some(port) = url.port() else {
            return Ok(None);
        };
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
        let receipt_result = started(child.as_raw_handle()).and_then(|started| {
            fs::write(
                receipt_path,
                serde_json::to_vec(&Receipt {
                    pid: child.id(),
                    started,
                })?,
            )
        });
        let mut process = Process::Child(child);
        if let Err(error) = receipt_result {
            process.stop()?;
            return Err(error);
        }
        Ok(Some(process))
    }

    #[test]
    fn reopens_a_detached_process_and_checks_its_creation_time() {
        let system = std::env::var_os("SystemRoot").unwrap();
        let child = Command::new(Path::new(&system).join("System32/ping.exe"))
            .args(["-t", "127.0.0.1"])
            .stdin(Stdio::null())
            .stdout(Stdio::null())
            .stderr(Stdio::null())
            .creation_flags(CREATE_NO_WINDOW)
            .spawn()
            .unwrap();
        let mut receipt = Receipt {
            pid: child.id(),
            started: started(child.as_raw_handle()).unwrap(),
        };
        let path = std::env::temp_dir().join(format!("exile-market-test-{}.json", receipt.pid));
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        drop(child);
        let mut owned = reconnect(&path).expect("detached process is still alive");
        receipt.started -= 1;
        fs::write(&path, serde_json::to_vec(&receipt).unwrap()).unwrap();
        let stale_rejected = reconnect(&path).is_none();
        owned.stop().unwrap();
        fs::remove_file(path).unwrap();
        assert!(stale_rejected);
    }
}

#[cfg(windows)]
pub use windows::LocalMarket;

#[cfg(not(windows))]
pub struct LocalMarket;

#[cfg(not(windows))]
impl LocalMarket {
    pub fn start(_: &std::path::Path, _: &std::path::Path, _: &str) -> Self {
        Self
    }
    pub fn stop(&self) -> Result<(), String> {
        Ok(())
    }
}

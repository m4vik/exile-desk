#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod legacy;
use std::{fs,io::{Read,Seek,SeekFrom},path::PathBuf,sync::Mutex,time::{Duration,Instant}};
use rusqlite::{params,Connection,OptionalExtension};
use serde::{Deserialize,Serialize};
use tauri::{Emitter,Manager,State};
mod hotkeys;
mod item_clipboard;
mod loot_filter;
mod market_process;
mod overlay;
mod zones;

#[derive(Default,Clone,Serialize,Deserialize)]
struct Step { name:String,zone:String,hint:String }
#[derive(Default,Clone,Serialize,Deserialize)]
struct Run { build:String,steps:Vec<Step>,times:Vec<u64>,elapsed:u64,running:bool,finished:bool }
struct Engine { db:Connection,run:Run,since:Option<Instant>,log:String,offset:u64,pending:Vec<u8>,zone:String,log_error:Option<String>,edit:bool }
impl Engine {
 fn elapsed(&self)->u64{self.run.elapsed+self.since.map_or(0,|t|t.elapsed().as_millis() as u64)}
 fn snapshot(&self)->Run{let mut r=self.run.clone();r.elapsed=self.elapsed();r}
 fn save(&self)->Result<(),String>{put(&self.db,"run",&serde_json::to_string(&self.snapshot()).map_err(err)?)}
 fn split(&mut self)->Result<(),String>{
   let idx=self.run.times.len();
   self.split_to(idx)
 }
 fn split_to(&mut self,target_idx:usize)->Result<(),String>{
   if !self.run.running||target_idx<self.run.times.len()||target_idx>=self.run.steps.len(){return Ok(())}
   let mut next=self.snapshot();
   while next.times.len()<=target_idx{next.times.push(next.elapsed);}
   if next.times.len()>=next.steps.len(){next.finished=true;next.running=false;}
   let data=serde_json::to_string(&next).map_err(err)?;let tx=self.db.transaction().map_err(err)?;
   if next.finished{tx.execute("INSERT INTO history(data) VALUES(?)",[&data]).map_err(err)?;}
   put(&tx,"run",&data)?;tx.commit().map_err(err)?;
   self.since=if next.running{Some(Instant::now())}else{None};self.run=next;Ok(())
 }
}
fn err(e:impl std::fmt::Display)->String{e.to_string()}
fn put(db:&Connection,key:&str,value:&str)->Result<(),String>{db.execute("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)",params![key,value]).map(|_|()).map_err(err)}
fn get(db:&Connection,key:&str)->Result<Option<String>,String>{db.query_row("SELECT v FROM kv WHERE k=?",[key],|r|r.get(0)).optional().map_err(err)}
type Shared=Mutex<Engine>;
#[tauri::command] fn data_get(state:State<Shared>,key:String)->Result<Option<String>,String>{get(&state.lock().map_err(err)?.db,&key)}
#[tauri::command] fn data_set(state:State<Shared>,key:String,value:String)->Result<(),String>{put(&state.lock().map_err(err)?.db,&key,&value)}
#[tauri::command] fn compare_set_craft_library(state:State<Shared>,expected:Option<String>,value:String)->Result<bool,String>{
 let mut e=state.lock().map_err(err)?;
 let tx=e.db.transaction_with_behavior(rusqlite::TransactionBehavior::Immediate).map_err(err)?;
 const KEY:&str="craft-project-library-v1";
 if get(&tx,KEY)?!=expected{return Ok(false)}
 put(&tx,KEY,&value)?;
 tx.commit().map_err(err)?;
 Ok(true)
}
#[tauri::command] fn status(state:State<Shared>)->Result<serde_json::Value,String>{let e=state.lock().map_err(err)?;Ok(serde_json::json!({"run":e.snapshot(),"zone":e.zone,"log":e.log,"logError":e.log_error,"edit":e.edit}))}
#[tauri::command] fn history(state:State<Shared>)->Result<Vec<Run>,String>{let e=state.lock().map_err(err)?;let mut q=e.db.prepare("SELECT data FROM history ORDER BY id DESC").map_err(err)?;
 let rows=q.query_map([],|r|r.get::<_,String>(0)).map_err(err)?; rows.map(|r|serde_json::from_str(&r.map_err(err)?).map_err(err)).collect()}
#[tauri::command] fn action(app:tauri::AppHandle,state:State<Shared>,kind:String,build:Option<String>,steps:Option<Vec<Step>>)->Result<(),String>{
 let mut e=state.lock().map_err(err)?;
 match kind.as_str(){
 "start"=>{if !e.run.finished&&!e.run.steps.is_empty(){return Err("Сначала заверши или сбрось текущий забег".into())}
 let steps=steps.unwrap_or_default();if steps.is_empty()||steps.iter().any(|s|s.name.trim().is_empty()){return Err("Добавь этапы маршрута".into())}
 e.align_log();
 e.run=Run{build:build.unwrap_or_default(),steps,running:true,..Default::default()};e.since=Some(Instant::now());},
 "split"=>{e.split()?},
 "pause" if e.run.running=>{e.run.elapsed=e.elapsed();e.run.running=false;e.since=None;},
 "resume" if !e.run.running&&!e.run.finished&&!e.run.steps.is_empty()=>{e.align_log();e.run.running=true;e.since=Some(Instant::now());},
 "undo" if !e.run.finished=>{e.run.times.pop();},
 "reset"=>{e.run=Run::default();e.since=None}, _=>{} }
 e.save()?;drop(e);app.emit("changed",()).map_err(err)
}
fn find_default_client_log()->Option<String>{
 let candidates=[
  r"C:\Program Files (x86)\Grinding Gear Games\Path of Exile 2\logs\Client.txt",
  r"C:\Program Files (x86)\Steam\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"D:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"E:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"F:\SteamLibrary\steamapps\common\Path of Exile 2\logs\Client.txt",
  r"D:\Games\Path of Exile 2\logs\Client.txt",
  r"C:\Program Files\Epic Games\PathOfExile2\logs\Client.txt",
 ];
 candidates.iter().find(|p|std::path::Path::new(p).is_file()).map(|p|(*p).to_string())
}
#[tauri::command] fn detect_client_log(app:tauri::AppHandle,state:State<Shared>)->Result<String,String>{
 let found=find_default_client_log().ok_or("Client.txt не найден в стандартных папках PoE 2. Укажи путь в Настройках.")?;
 let mut e=state.lock().map_err(err)?;
 let (offset,zone)=log_tail(std::path::Path::new(&found)).map_err(err)?;
 put(&e.db,"log",&found)?;e.log=found.clone();e.offset=offset;e.zone=zone;e.log_error=None;e.pending.clear();
 drop(e);app.emit("changed",()).map_err(err)?;
 Ok(found)
}
#[tauri::command] fn set_log(app:tauri::AppHandle,state:State<Shared>,path:String)->Result<(),String>{let mut e=state.lock().map_err(err)?;
 let p=PathBuf::from(&path);if !p.file_name().is_some_and(|n|n.eq_ignore_ascii_case("Client.txt")){return Err("Выбери файл Client.txt".into())}
 let (offset,zone)=log_tail(&p).map_err(err)?;
 put(&e.db,"log",&path)?;e.log=path;e.offset=offset;e.zone=zone;e.log_error=None;e.pending.clear();
 drop(e);app.emit("changed",()).map_err(err)}
fn log_tail(path:&std::path::Path)->std::io::Result<(u64,String)>{
 let mut f=fs::File::open(path)?;
 let end=f.metadata()?.len();
 let start=end.saturating_sub(65536);
 f.seek(SeekFrom::Start(start))?;
 let mut buffer=Vec::new();
 f.take(end-start).read_to_end(&mut buffer)?;
 let content=String::from_utf8_lossy(&buffer);
 let zone=content.rsplit_once('\n').and_then(|(complete,_)|complete.lines().rev().find_map(parse_zone)).unwrap_or("").to_owned();
 Ok((end,zone))
}
impl Engine{
 fn align_log(&mut self){
  if self.log.is_empty(){return}
  match log_tail(std::path::Path::new(&self.log)){
   Ok((offset,zone))=>{self.offset=offset;self.zone=zone;self.pending.clear();self.log_error=None;}
   Err(error)=>{self.log_error=Some(err(error));}
  }
 }
}
fn parse_zone(line:&str)->Option<&str>{
 if let Some((_,area))=line.split_once("Generating level "){return area.split_once(" area \"")?.1.split_once('"').map(|x|x.0)}
 let msg=line.split_once("] : ")?.1;
 ["You have entered ","Вы вошли в область "].iter().find_map(|p|msg.strip_prefix(p)).map(|x|x.trim_end_matches('.'))
}
fn poll(e:&mut Engine)->Result<bool,String>{
 if e.log.is_empty(){return Ok(false)}let mut f=fs::File::open(&e.log).map_err(err)?;let len=f.metadata().map_err(err)?.len();
 if len<e.offset{e.offset=0;e.pending.clear()} if len==e.offset{return Ok(false)}
 f.seek(SeekFrom::Start(e.offset)).map_err(err)?;let mut buf=vec![];let n=f.take(262144).read_to_end(&mut buf).map_err(err)?;
 e.offset+=n as u64;e.pending.extend(buf);let Some(end)=e.pending.iter().rposition(|x|*x==b'\n')else{return Ok(false)};
 let lines=e.pending.drain(..=end).collect::<Vec<_>>();let mut changed=false;
 for line in String::from_utf8_lossy(&lines).lines(){if let Some(z)=parse_zone(line){e.zone=z.to_owned();changed=true;
 if e.run.running{
  let step_zones:Vec<&str>=e.run.steps.iter().map(|s|s.zone.as_str()).collect();
  if let Some(target)=zones::resolve_advance(&step_zones,e.run.times.len(),z){e.split_to(target)?;}
 }else if e.run.steps.is_empty()||e.run.finished{
  // Auto-start saved campaign route when player enters starting zone (Exile UI behavior)
  if let Ok(Some(saved_raw))=get(&e.db,"route"){
   if let Ok(saved)=serde_json::from_str::<serde_json::Value>(&saved_raw){
    if let (Some(build_name),Ok(saved_steps))=(saved["build"].as_str(),serde_json::from_value::<Vec<Step>>(saved["steps"].clone())){
     if !saved_steps.is_empty()&&(zones::matches(&saved_steps[0].zone,z)||zones::matches("The Riverbank",z)){
      e.run=Run{build:build_name.to_owned(),steps:saved_steps,running:true,..Default::default()};
      e.since=Some(Instant::now());
      let step_zones:Vec<&str>=e.run.steps.iter().map(|s|s.zone.as_str()).collect();
      if let Some(target)=zones::resolve_advance(&step_zones,0,z){e.split_to(target)?;}
      e.save()?;
     }
    }
   }
  }
 }}}
 Ok(changed)
}
#[tauri::command] fn hud(app:tauri::AppHandle,state:State<Shared>,mode:String)->Result<(),String>{
 let w=app.get_webview_window("hud").ok_or("HUD закрыт")?;
 if mode=="hide"{w.hide().map_err(err)?;}else{
 let editing=mode=="edit";
 w.set_size(tauri::LogicalSize::new(320.0,if editing{340.0}else{240.0})).map_err(err)?;
 state.lock().map_err(err)?.edit=editing;
 if !w.is_visible().map_err(err)?{
   if let Some(m)=app.get_webview_window("main").and_then(|m|m.current_monitor().ok().flatten()){
     let origin=m.position();let key=format!("hud-position-{:?}",m.name());
     let saved=get(&state.lock().map_err(err)?.db,&key)?.and_then(|s|serde_json::from_str::<(i32,i32)>(&s).ok()).unwrap_or((24,120));
     let size=w.outer_size().map_err(err)?;let max_x=m.size().width.saturating_sub(size.width) as i32;let max_y=m.size().height.saturating_sub(size.height) as i32;
     w.set_position(tauri::PhysicalPosition::new(origin.x+saved.0.clamp(0,max_x),origin.y+saved.1.clamp(0,max_y))).map_err(err)?;
   }
 }
 w.set_ignore_cursor_events(!editing).map_err(err)?;w.set_focusable(editing).map_err(err)?;w.show().map_err(err)?;
 if !editing{if let Some(m)=w.current_monitor().map_err(err)?{let pos=w.outer_position().map_err(err)?;
 put(&state.lock().map_err(err)?.db,&format!("hud-position-{:?}",m.name()),&serde_json::to_string(&(pos.x-m.position().x,pos.y-m.position().y)).map_err(err)?)?;}}
 }app.emit("changed",()).map_err(err)
}
#[tauri::command]
fn open_craft_video(video_id: String, seconds: u32) -> Result<(), String> {
 if video_id.len() != 11 || !video_id.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'_' || b == b'-') {
  return Err("Некорректный адрес видео".into());
 }
 let url = format!("https://www.youtube.com/watch?v={video_id}&t={seconds}s");
 std::process::Command::new("explorer.exe").arg(url).spawn().map(|_| ()).map_err(err)
}
#[tauri::command]
fn trade_link(url: String, open: bool) -> Result<String,String> {
 let parsed=tauri::Url::parse(url.trim()).map_err(|_|"Проверь адрес Trade.")?;
 let segments:Vec<_>=parsed.path_segments().into_iter().flatten().collect();
 let official=parsed.scheme()=="https" && parsed.host_str()==Some("www.pathofexile.com")
  && parsed.username().is_empty() && parsed.password().is_none() && parsed.port().is_none();
 let search=match segments.as_slice(){
  ["trade2","search","poe2",league]=>!league.is_empty() && (open||parsed.query().is_some()),
  ["trade2","search","poe2",league,id]=>!league.is_empty() && !id.is_empty(),
  _=>false,
 };
 if !official||!search{return Err("Нужна ссылка на поиск PoE 2 с www.pathofexile.com.".into())}
 let canonical=parsed.to_string();
 if open{std::process::Command::new("explorer.exe").arg(&canonical).spawn().map_err(err)?;}
 Ok(canonical)
}
fn main(){tauri::Builder::default().plugin(tauri_plugin_global_shortcut::Builder::new().build())
 .setup(|app|{
 let isolated=std::env::var_os("EXILE_DESK_PROFILE").map(PathBuf::from);let dir=isolated.clone().unwrap_or(app.path().app_data_dir()?);fs::create_dir_all(&dir)?;let mut db=Connection::open(dir.join("desk.sqlite"))?;
 db.execute_batch("PRAGMA journal_mode=WAL; CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY,v TEXT);CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY,data TEXT);")?;
 if let Some(local)=std::env::var_os("LOCALAPPDATA").filter(|_|isolated.is_none()){legacy::import(&mut db,&PathBuf::from(local).join("ExileDesk"))?;}
 let mut run:Run=get(&db,"run")?.and_then(|s|serde_json::from_str(&s).ok()).unwrap_or_default();run.running=false;
 let mut log=get(&db,"log")?.unwrap_or_default();
 if log.is_empty(){
  if let Some(detected)=find_default_client_log(){
   let _=put(&db,"log",&detected);
   log=detected;
  }
 }
 let connection=get(&db,"connection")?.and_then(|value|serde_json::from_str::<serde_json::Value>(&value).ok());
 let market_host=connection.as_ref().and_then(|value|value["host"].as_str()).unwrap_or("http://127.0.0.1:4178");
 app.manage(market_process::LocalMarket::start(&app.path().resource_dir()?,&dir,market_host));
 let mut engine=Engine{db,run,since:None,log,offset:0,pending:vec![],zone:String::new(),log_error:None,edit:false};
 engine.align_log();
 app.manage(Mutex::new(engine));
 hotkeys::init(app.handle())?;
 for config in &app.config().app.windows {
  tauri::WebviewWindowBuilder::from_config(app,config)?.build()?;
 }
 let h=app.handle().clone();std::thread::spawn(move||{let mut counter=0;loop{
  std::thread::sleep(Duration::from_millis(500));
  let st=h.state::<Shared>();let mut e=st.lock().unwrap();
  let old_error=e.log_error.take();
  let changed=match poll(&mut e){Ok(changed)=>changed,Err(error)=>{e.log_error=Some(error);false}};
  let report=changed||e.log_error!=old_error;
  counter+=1;if counter%10==0&&e.run.running{let _=e.save();}
  drop(e);if report{let _=h.emit("changed",());}
 }});Ok(())
 }).on_window_event(|w,event|{
  if let tauri::WindowEvent::CloseRequested{api,..}=event{
   if w.label()=="main"{if let Ok(e)=w.state::<Shared>().lock(){let _=e.save();}w.state::<market_process::LocalMarket>().stop();w.app_handle().exit(0);}
   if w.label()=="overlay"{api.prevent_close();let _=overlay::open_overlay(w.app_handle().clone(),"hide".into());}
  }
 })
 .invoke_handler(tauri::generate_handler![data_get,data_set,compare_set_craft_library,status,history,action,detect_client_log,set_log,hud,open_craft_video,trade_link,overlay::open_overlay,item_clipboard::read_item_clipboard,loot_filter::loot_filter_status,loot_filter::write_loot_filter,hotkeys::hotkey_settings,hotkeys::set_hotkey]).run(tauri::generate_context!()).expect("Exile Desk");}

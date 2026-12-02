use super::{action,err,get,hud,put,Shared};
use serde::Serialize;
use std::{collections::BTreeMap,sync::Mutex};
use tauri::{AppHandle,Emitter,Manager};
use tauri_plugin_global_shortcut::{GlobalShortcutExt,Shortcut,ShortcutState};

const DEFAULTS:[(&str,&str);4]=[
 ("dashboard","Control+Shift+Space"),("split","Control+Shift+F9"),
 ("toggle","Control+Shift+F10"),("edit","Control+Shift+F8"),
];

#[derive(Clone,Serialize)]
struct Binding{key:String,error:Option<String>}
type Bindings=Mutex<BTreeMap<String,Binding>>;

fn register(app:&AppHandle,key:Shortcut,command:String)->Result<(),String>{
 app.global_shortcut().on_shortcut(key,move |app,_,event|{
  if event.state()!=ShortcutState::Pressed{return}
  if command=="dashboard"{
   if let Some(w)=app.get_webview_window("main"){
    if w.is_focused().unwrap_or(false)&&w.is_always_on_top().unwrap_or(false){
     let _=w.hide();let _=w.set_always_on_top(false);
    }else{
     let _=w.unminimize();let _=w.set_always_on_top(true);let _=w.show();let _=w.set_focus();let _=w.emit("dashboard",());
    }
   }
   return
  }
  let state=app.state::<Shared>();
  if command=="split"{let _=action(app.clone(),state,"split".into(),None,None);return}
  let editing=state.lock().map(|e|e.edit).unwrap_or(false);
  let visible=app.get_webview_window("hud").and_then(|w|w.is_visible().ok()).unwrap_or(false);
  let mode=match command.as_str(){"toggle" if visible=>"hide","edit" if !editing=>"edit",_=>"view"};
  let _=hud(app.clone(),state,mode.into());
 }).map_err(err)
}

pub fn init(app:&AppHandle)->Result<(),String>{
 let mut bindings=BTreeMap::<String,Binding>::new();
 let state=app.state::<Shared>();
 for (command,default) in DEFAULTS{
  let key=get(&state.lock().map_err(err)?.db,&format!("shortcut-{command}"))?.unwrap_or_else(||default.into());
  let error=key.parse::<Shortcut>().map_err(err).and_then(|shortcut|register(app,shortcut,command.into())).err();
  bindings.insert(command.into(),Binding{key,error});
 }
 app.manage(Mutex::new(bindings));
 Ok(())
}

#[tauri::command]
pub async fn hotkey_settings(app:AppHandle)->Result<serde_json::Value,String>{
 let state=app.state::<Bindings>();
 let bindings=state.lock().map_err(err)?;
 serde_json::to_value(&*bindings).map_err(err)
}

#[tauri::command]
pub async fn set_hotkey(app:AppHandle,command:String,key:String)->Result<(),String>{
 let default=DEFAULTS.iter().find(|(name,_)|*name==command).map(|(_,key)|*key).ok_or("Неизвестное действие")?;
 let key=if key.trim().is_empty(){default.to_owned()}else{key.trim().to_owned()};
 let next=key.parse::<Shortcut>().map_err(|_|"Формат сочетания: Control+Shift+F9")?;
 if next.mods.is_empty(){return Err("Добавь Ctrl, Alt, Shift или Win.".into())}
 let state=app.state::<Bindings>();
 let mut bindings=state.lock().map_err(err)?;
 let old=bindings.get(&command).ok_or("Настройки ещё не загружены")?.clone();
 let previous=old.key.parse::<Shortcut>().ok().filter(|_|old.error.is_none());
 if previous==Some(next){return Ok(())}
 if app.global_shortcut().is_registered(next){return Err("Это сочетание уже назначено другому действию.".into())}
 register(&app,next,command.clone()).map_err(|e|format!("Сочетание недоступно. {e}"))?;
 if let Some(prior)=previous{
  if let Err(error)=app.global_shortcut().unregister(prior){
   let _=app.global_shortcut().unregister(next);
   return Err(err(error));
  }
 }
 let result=(||{
  let engine=app.state::<Shared>();let engine=engine.lock().map_err(err)?;
  put(&engine.db,&format!("shortcut-{command}"),&key)
 })();
 if let Err(error)=result{
  let _=app.global_shortcut().unregister(next);
  if let Some(prior)=previous{
   if let Err(restore)=register(&app,prior,command.clone()){
    bindings.insert(command,Binding{key:old.key,error:Some(restore)});
   }
  }
  return Err(error);
 }
 bindings.insert(command,Binding{key,error:None});
 Ok(())
}

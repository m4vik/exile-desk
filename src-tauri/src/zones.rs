use std::{collections::BTreeMap,sync::OnceLock};

fn aliases()->&'static BTreeMap<String,String>{
 static ALIASES:OnceLock<BTreeMap<String,String>>=OnceLock::new();
 ALIASES.get_or_init(||serde_json::from_str(include_str!("../../shared/campaignZones.json")).expect("valid campaign zone data"))
}

pub fn matches(expected:&str,observed:&str)->bool{
 let names=aliases();
 expected.split('|').map(str::trim).filter(|alias|!alias.is_empty()).any(|alias|{
  alias.eq_ignore_ascii_case(observed)||names.iter().any(|(id,name)|
   (id.eq_ignore_ascii_case(observed)&&name.eq_ignore_ascii_case(alias))||
   (name.eq_ignore_ascii_case(observed)&&id.eq_ignore_ascii_case(alias)))
 })
}

#[cfg(test)]
mod tests{
 use super::matches;
 #[test]
 fn maps_legacy_area_names_without_conflating_town_and_field(){
  assert!(matches(" Clearfell Encampment | Town ","G1_TOWN"));
  assert!(matches("G1_13_1","Ogham Farmlands"));
  assert!(!matches("Clearfell","G1_town"));
  assert!(!matches("Ogham Village","G1_13_1"));
  assert!(!matches("","G1_4"));
 }
 #[test]
 fn matches_act_two_variants_and_excludes_unrelated_zones(){
  assert!(matches("The Halani Gates","G2_3a"));
  assert!(matches("The Halani Gates","G2_3s"));
  assert!(matches("The Ardura Caravan","G2_town"));
  assert!(matches("Dreadnought","G2_12"));
  assert!(!matches("Deshar","G2_9_2"));
  assert!(!matches("G2_3","G2_3s"));
 }
 #[test]
 fn separates_jungle_returns_from_waterways(){
  assert!(matches("The Matlan Waterways","G3_2_2"));
  assert!(matches("The Azak Bog | Azak Bog","G3_7"));
  assert!(!matches("Jungle Ruins","G3_2_2"));
  assert!(!matches("Infested Barrens","G3_2_2"));
 }
 #[test]
 fn recognizes_act_four_story_variants(){
  assert!(matches("Arastas","G4_8a"));
  assert!(matches("Arastas","G4_8b"));
  assert!(matches("Ngakanu","G4_11_1b"));
  assert!(!matches("Heart of the Tribe","G4_11_1b"));
 }
 #[test]
 fn distinguishes_interlude_areas_from_campaign_areas(){
  assert!(matches("The Glade","P3_Town"));
  assert!(matches("Sel Khari Sanctuary","P2_3"));
  assert!(matches("The Galai Gates","P2_5"));
  assert!(!matches("The Halani Gates","P2_5"));
  assert!(!matches("Ogham Farmlands","P1_1"));
  assert!(!matches("","P3_7"));
 }
}

import type {Step} from './native';

// Main progression for 0.5.5, adapted from Domistae's Sandswept to Ziggurat.
export const actThreeRoute:Step[]=[
 {name:'Войти в Sandswept Marsh',zone:'Sandswept Marsh',hint:'После Jamanra вернись на караван и выбери у Asala переход в Sandswept Marsh.'},
 {name:'Войти в лагерь Ziggurat',zone:'Ziggurat Encampment',hint:'Поговори с Hooded One и доберись до лагеря. Rootdredge можно оставить, если камень не нужен.'},
 {name:'Войти в Jungle Ruins',zone:'Jungle Ruins',hint:'Поговори с Alva, Oswald и Hooded One. Перед выходом проверь фласку у Servi.'},
 {name:'Войти в Infested Barrens',zone:'Infested Barrens',hint:'В Jungle Ruins поговори с исследователями у лагерей для ориентира. При необходимости возьми очки за Silverfist и яд из Venom Crypts.'},
 {name:'Войти в Chimeral Wetlands',zone:'Chimeral Wetlands',hint:'Найди Alva и точку перехода рядом, затем двигайся к Wetlands.'},
 {name:'Войти в Jiquani’s Machinarium',zone:"Jiquani's Machinarium",hint:'Победи Xyclucian и найди проход за боссом. Если собираешься на Trial of Chaos, забери Ultimatum и открой точку перехода.'},
 {name:'Войти в Jiquani’s Sanctum',zone:"Jiquani's Sanctum",hint:'Используй малое ядро на алтаре у Alva. Ищи следующие ядра на противоположных концах зоны. Blackjaw можно закрыть по дороге ради сопротивления огню.'},
 {name:'Вернуться в Jungle Ruins',zone:'Jungle Ruins',hint:'В Sanctum активируй два генератора, вернись к большому ядру, победи Zicoatl и забери ядро.'},
 {name:'Войти в Matlan Waterways',zone:'The Matlan Waterways',hint:'Поставь большое ядро в алтарь в Jungle Ruins, чтобы открыть водные пути.'},
 {name:'Войти в Azak Bog',zone:'The Azak Bog | Azak Bog',hint:'Наступай на нажимные плиты по пути. Ищи боковой вход в болото из Waterways.'},
 {name:'Вернуться в лагерь с наградой Ignagduk',zone:'Ziggurat Encampment',hint:'Победи Ignagduk, забери бонус Spirit и возвращайся в лагерь.'},
 {name:'Войти в Drowned City',zone:'The Drowned City',hint:'За один визит сдай награды Servi, поговори с Alva внизу и выходи через нижний проход.'},
 {name:'Войти в Apex of Filth',zone:'Apex of Filth',hint:'Открой точку перехода Molten Vault, если нужен верстак. Победу над Mektul можно отложить до усиления билда.'},
 {name:'Вернуться с Temple Door Idol',zone:'Ziggurat Encampment',hint:'В Apex пройди узкий проход с точкой возрождения. Победи Queen of Filth, забери идол и вернись к Alva.'},
 {name:'Войти в Temple of Kopec',zone:'Temple of Kopec',hint:'Поговори с Alva и войди в дверь за ней.'},
 {name:'Войти в Utzaal',zone:'Utzaal',hint:'Победи Ketzuli. После диалога и возвращения в лагерь используй портал в прошлое, затем спустись в Utzaal.'},
 {name:'Войти в Aggorat',zone:'Aggorat',hint:'Держись мощёной дороги к Viper Napuatzi. Если нужен бонус очков, следи за Sacrificial Heart.'},
 {name:'Войти в Black Chambers',zone:'The Black Chambers',hint:'При наличии сердца используй жертвенный алтарь. Затем ищи выход к Black Chambers у края пирамиды.'},
 {name:'Победить Doryani',zone:'',hint:'Пройди Black Chambers и отметь финиш после победы над Doryani.'},
];

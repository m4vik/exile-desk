import {invoke} from '@tauri-apps/api/core';
export type Step={name:string;zone:string;hint:string};
export type Run={build:string;steps:Step[];times:number[];elapsed:number;running:boolean;finished:boolean};
export type Snapshot={run:Run;zone:string;log:string;logError:string|null;edit:boolean};
export const call=invoke;
export async function read<T>(key:string,fallback:T):Promise<T>{
 const raw=await invoke<string|null>('data_get',{key});return raw===null?fallback:JSON.parse(raw) as T;
}
export async function write(key:string,value:unknown){await invoke('data_set',{key,value:JSON.stringify(value)})}
export function clock(ms:number){const s=Math.floor(ms/1000);return [Math.floor(s/3600),Math.floor(s/60)%60,s%60].map(n=>String(n).padStart(2,'0')).join(':')}
export const route:Step[]=[
 {name:'Берег реки',zone:'',hint:'Подбери стартовое оружие и камень. Отметь сплит после босса.'},
 {name:'Лагерь Клирфелл',zone:'Clearfell Encampment',hint:'Подготовь список покупок до входа к торговцу.'},
 {name:'Выход в Клирфелл',zone:'Clearfell',hint:'Проверь активное умение и выйди из лагеря.'},
 {name:'Победа над Бейрой',zone:'',hint:'Возьми награду. Отметь ручной сплит после боя.'}
];
export const forestDrill:Step[]=[
 {name:'Лагерь → Clearfell',zone:'Clearfell',hint:'Перед выходом проверь ботинки на скорость и оружие, если пора менять базу. Заверши покупки за один визит.'},
 {name:'Clearfell → The Grelwood',zone:'The Grelwood',hint:'Возьми точку перехода в лесу. На этой тренировке цель — Red Vale.'},
 {name:'The Grelwood → The Red Vale',zone:'The Red Vale',hint:'Найди реку и следуй вдоль неё к выходу в Red Vale.'},
 {name:'Активировать три алтаря',zone:'',hint:'Обойди зону петлёй. Проверь центр, если на краях нашлись только два алтаря. Отметь сплит после третьего.'},
 {name:'Вернуться в лагерь',zone:'Clearfell Encampment',hint:'Вернись к Ренли за квестовыми шипами. Совмести сдачу с проверкой нужной базы.'},
 {name:'Вернуться в The Grelwood',zone:'The Grelwood',hint:'После сдачи воспользуйся точкой перехода в лес.'},
 {name:'Дерево душ',zone:'',hint:'Следуй вдоль светящихся корней к дереву. Отметь сплит после применения шипов.'},
 {name:'Войти в The Grim Tangle',zone:'The Grim Tangle',hint:'Ищи скопления оранжевых грибов по пути к Grim Tangle.'}
];

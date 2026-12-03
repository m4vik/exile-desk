import React, {useState} from 'react';
import {items} from './gameItemCatalog.json';
import atlasMap from './gameItemAtlas.json';
import {art} from './poe2Catalog.json';

type CatalogItem = [id: string, name: string, artPath: string];
const localArt: Readonly<Record<string, string>> = art;
const atlas: Readonly<Record<string, number>> = atlasMap;
const index = new Map<string, CatalogItem>();
const nameKey = (name: string) => name.trim().replace(/’/g, "'").toLowerCase();
for (const item of items as CatalogItem[]) {
  const [id, name, path] = item;
  for (const key of [id.toLowerCase(), id.split('/').at(-1)!.toLowerCase(), nameKey(name)]) {
    if (!index.has(key) || (!index.get(key)![2] && path)) index.set(key, item);
  }
}

const aliases = new Map<string, string>(Object.entries({
  divine: 'Divine Orb', chaos: 'Chaos Orb', exalted: 'Exalted Orb',
  alch: 'Orb of Alchemy', alchemy: 'Orb of Alchemy', chance: 'Orb of Chance', vaal: 'Vaal Orb',
  'greater-jeweller': "Greater Jeweller's Orb", 'perfect-jeweller': "Perfect Jeweller's Orb",
  whittling: 'Omen of Whittling', omen: 'Omen of Whittling',
  artificers: "Artificer's Orb", artificer: "Artificer's Orb", regal: 'Regal Orb',
  annul: 'Orb of Annulment', annulment: 'Orb of Annulment', mirror: 'Mirror of Kalandra',
  transmute: 'Orb of Transmutation', transmutation: 'Orb of Transmutation',
  augment: 'Orb of Augmentation', augmentation: 'Orb of Augmentation',
  waystone: 'Waystone (Tier 1)', atlas: 'Waystone (Tier 1)', map: 'Waystone (Tier 1)',
  'золото': 'Gold',
}));

function lookup(id: string) {
  const key = nameKey(id).replace(/^metadata\/items\//, '');
  const alias = aliases.get(key);
  return index.get(key) ?? (alias ? index.get(nameKey(alias)) : undefined);
}

export function currencyName(id: string): string {
  return lookup(id)?.[1] ?? aliases.get(nameKey(id)) ?? (id.split('/').at(-1) ?? id).replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function currencyShortName(id: string): string {
  return currencyName(id).replace(/^Orb of /, '').replace(/ Orb$/, '').replace(/ of Kalandra$/, '');
}

const externalArt = (path: string) =>
  'https://repoe-fork.github.io/poe2/Art/' + path.split('/').map(encodeURIComponent).join('/') + '.webp';

function GameImage({src, className, size}: {src: string; className: string; size: number}) {
  const [failed, setFailed] = useState(false);
  return failed ? <span className={className} style={{width: size, height: size}} aria-hidden="true"/> :
    <img draggable={false} loading="lazy" decoding="async" referrerPolicy="no-referrer" className={className}
      style={{width: size, height: size}} src={src} alt="" onError={() => setFailed(true)}/>;
}

export function CurrencyIcon({id, fallbackId, size = 24, className = ''}: {
  id: string; fallbackId?: string; size?: number; className?: string;
}) {
  const classes = ('currency-icon ' + className).trim();
  const entry = lookup(id) ?? (fallbackId ? lookup(fallbackId) : undefined);
  const local = localArt[id] ?? (entry ? localArt[entry[1]] : fallbackId ? localArt[fallbackId] : undefined);
  if (local) return <GameImage key={local} src={local} size={size} className={classes}/>;
  const path = entry?.[2];
  const slot = path ? atlas[path] : undefined;
  if (slot !== undefined) {
    const column = slot % 16;
    const row = Math.floor(slot / 16) % 16;
    return <span aria-hidden="true" className={classes + ' item-art-sprite'} style={{
      width: size, height: size,
      backgroundImage: 'url(/catalog/game-items-' + Math.floor(slot / 256) + '.webp)',
      backgroundPosition: (column / 15 * 100) + '% ' + (row / 15 * 100) + '%',
    }}/>;
  }
  if (path) return <GameImage key={path} src={externalArt(path)} size={size} className={classes}/>;
  return <span className={classes} style={{width: size, height: size}} aria-hidden="true"/>;
}

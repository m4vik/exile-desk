import React from 'react';
import regalImg from './assets/images/poe2_regal_orb_1796234446478.jpg';
import annulImg from './assets/images/poe2_annul_orb_1796234448098.jpg';
import mirrorImg from './assets/images/poe2_mirror_kalandra_1796234452473.jpg';
import transmuteImg from './assets/images/poe2_transmute_orb_1796234450041.jpg';
import augmentImg from './assets/images/poe2_augment_orb_1796234452763.jpg';
import waystoneImg from './assets/images/poe2_waystone_atlas_1796234463938.jpg';

type ArtEntry = {
  codes: string[];
  label: string;
  src: string;
  framed?: boolean;
};

const ART_ENTRIES: ArtEntry[] = [
  {codes: ['CurrencyModValues', 'divine', 'divine orb'], label: 'Divine Orb', src: '/icons/divine.png'},
  {codes: ['CurrencyRerollRare', 'chaos', 'chaos orb'], label: 'Chaos Orb', src: '/icons/chaos.png'},
  {codes: ['CurrencyAddModToRare', 'exalted', 'exalted orb'], label: 'Exalted Orb', src: '/icons/exalted.png'},
  {codes: ['CurrencyUpgradeToRare', 'alch', 'alchemy', 'orb of alchemy'], label: 'Orb of Alchemy', src: '/icons/alch.png'},
  {codes: ['CurrencyUpgradeToUnique', 'chance', 'orb of chance'], label: 'Orb of Chance', src: '/icons/chance.png'},
  {codes: ['CurrencyRerollUnique', 'vaal', 'vaal orb'], label: 'Vaal Orb', src: '/icons/vaal.png'},
  {codes: ['GreaterJewellersOrb', 'greater-jeweller', "greater jeweller's orb"], label: "Greater Jeweller's Orb", src: '/icons/greater-jeweller.png'},
  {codes: ['PerfectJewellersOrb', 'perfect-jeweller', "perfect jeweller's orb"], label: "Perfect Jeweller's Orb", src: '/icons/perfect-jeweller.png'},
  {codes: ['OmenOfWhittling', 'whittling', 'omen of whittling', 'omen'], label: 'Omen of Whittling', src: '/icons/whittling.png'},
  {codes: ['ArtificersOrb', 'artificers', 'artificer', "artificer's orb"], label: "Artificer's Orb", src: '/icons/artificers.png'},
  {codes: ['CurrencyUpgradeMagicToRare', 'regal', 'regal orb'], label: 'Regal Orb', src: regalImg, framed: true},
  {codes: ['CurrencyRemoveMod', 'annul', 'annulment', 'orb of annulment'], label: 'Orb of Annulment', src: annulImg, framed: true},
  {codes: ['CurrencyDuplicate', 'mirror', 'mirror of kalandra'], label: 'Mirror of Kalandra', src: mirrorImg, framed: true},
  {codes: ['CurrencyUpgradeToMagic', 'transmute', 'transmutation', 'orb of transmutation'], label: 'Orb of Transmutation', src: transmuteImg, framed: true},
  {codes: ['CurrencyAddModToMagic', 'augment', 'augmentation', 'orb of augmentation'], label: 'Orb of Augmentation', src: augmentImg, framed: true},
  {codes: ['Waystone', 'waystone', 'atlas', 'map'], label: 'Waystone', src: waystoneImg, framed: true},
];

function lookup(id: string): ArtEntry | undefined {
  const raw = id.trim();
  if (!raw) return undefined;
  const tail = raw.split('/').at(-1)?.toLowerCase() ?? raw.toLowerCase();
  const full = raw.toLowerCase();
  return ART_ENTRIES.find(entry =>
    entry.codes.some(code => {
      const low = code.toLowerCase();
      return low === tail || low === full;
    }) || entry.label.toLowerCase() === tail || entry.label.toLowerCase() === full,
  );
}

export function currencyImageSrc(id: string): string | null {
  return lookup(id)?.src ?? null;
}

export function currencyName(id: string): string {
  const found = lookup(id);
  if (found) return found.label;
  return (id.split('/').at(-1) ?? id).replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function currencyShortName(id: string): string {
  const full = currencyName(id);
  return full
    .replace(/^Orb of /, '')
    .replace(/ Orb$/, '')
    .replace(/ of Kalandra$/, '')
    .replace(/ of Whittling$/, ' Whittling');
}

export function CurrencyIcon({
  id,
  size = 24,
  className = '',
}: {
  id: string;
  size?: number;
  className?: string;
}) {
  const entry = lookup(id);
  if (entry) {
    return (
      <img
        draggable={false}
        referrerPolicy="no-referrer"
        className={`currency-icon ${entry.framed ? 'currency-icon-framed' : ''} ${className}`.trim()}
        style={{width: size, height: size}}
        src={entry.src}
        alt=""
      />
    );
  }
  const low = id.toLowerCase();
  if (low.includes('essence')) {
    return (
      <svg className={`currency-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <polygon points="12,2 20,9 17,21 7,21 4,9" fill="#213540" stroke="#7fd8f5" strokeWidth="1.6" />
        <polygon points="12,5.5 16.5,10 14.5,18 9.5,18 7.5,10" fill="#4aaad4" opacity="0.55" />
      </svg>
    );
  }
  if (low.includes('omen') || low.includes('sinistral') || low.includes('dextral')) {
    return (
      <img
        draggable={false}
        referrerPolicy="no-referrer"
        className={`currency-icon ${className}`.trim()}
        style={{width: size, height: size}}
        src="/icons/whittling.png"
        alt=""
      />
    );
  }
  if (low.includes('gold') || low.includes('золот')) {
    return (
      <svg className={`currency-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
        <circle cx="12" cy="12" r="9" fill="#3a2f15" stroke="#e8c36a" strokeWidth="1.7" />
        <circle cx="12" cy="12" r="5.5" fill="none" stroke="#e8c36a" strokeWidth="1.2" opacity="0.7" />
      </svg>
    );
  }
  return (
    <svg className={`currency-icon ${className}`.trim()} width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <circle cx="12" cy="12" r="8.5" fill="#1e2723" stroke="#6d8277" strokeWidth="1.5" />
      <path d="M12 7l4 5-4 5-4-5z" fill="#b6e7ae" opacity="0.7" />
    </svg>
  );
}

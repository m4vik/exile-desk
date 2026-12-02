import React from 'react';

const currencyArt = [
  ['CurrencyModValues', 'Divine Orb', 'divine'],
  ['CurrencyRerollRare', 'Chaos Orb', 'chaos'],
  ['CurrencyAddModToRare', 'Exalted Orb', 'exalted'],
  ['CurrencyUpgradeToRare', 'Orb of Alchemy', 'alch'],
  ['CurrencyUpgradeToUnique', 'Orb of Chance', 'chance'],
  ['CurrencyRerollUnique', 'Vaal Orb', 'vaal'],
  ['GreaterJewellersOrb', "Greater Jeweller's Orb", 'greater-jeweller'],
  ['PerfectJewellersOrb', "Perfect Jeweller's Orb", 'perfect-jeweller'],
  ['OmenOfWhittling', 'Omen of Whittling', 'whittling'],
  ['ArtificersOrb', "Artificer's Orb", 'artificers'],
];

function lookup(id: string) {
  const key = id.split('/').at(-1)?.toLowerCase();
  return currencyArt.find(([code, label]) => code.toLowerCase() === key || label.toLowerCase() === key);
}

export function currencyName(id: string) {
  return lookup(id)?.[1] ?? (id.split('/').at(-1) ?? id).replace(/([a-z])([A-Z])/g, '$1 $2');
}

export function CurrencyIcon({id}: {id: string}) {
  const currency = lookup(id);
  return currency
    ? <img draggable={false} className="currency-icon" src={`/icons/${currency[2]}.png`} alt="" />
    : null;
}


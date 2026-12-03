import {displayZone} from './actOneRoute';
import rewards from './campaignRewards.json';

export function CampaignRewardHint({zone}: {zone?: string}) {
  if (!zone) return null;
  const name = displayZone(zone).replace(/ \([^)]*\)$/, '').toLowerCase();
  const matches = rewards.filter(item => item.zoneId === zone || item.zone.toLowerCase() === name);
  return matches.length ? <div className="hud-reward" aria-label="Бонусы зоны">
    {matches.map(item => <small key={item.description} title={item.description}>◆ {item.reward}</small>)}
  </div> : null;
}

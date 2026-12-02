import {splitCampaignHint} from '../shared/campaignStarters';

export function HudStepHint({hint}: {hint?: string}) {
  if (!hint) return null;
  const {instruction, starter, build} = splitCampaignHint(hint);
  return <>
    {instruction && <div className="muted">{instruction}</div>}
    {starter && <div className="hud-build"><b>Стартер 0.5.5</b> {starter}</div>}
    {build && <div className="hud-build"><b>PoB2</b> {build}</div>}
  </>;
}

import { claimDaily, refreshProfile, me } from '../net/api';
import { modal } from './dom';
import { play } from '../audio';

/** Gives the daily login reward if it's switched on and not yet claimed today. */
export async function checkDailyReward() {
  if (!me()) return;
  try {
    const r = await claimDaily();
    if (!r.enabled || !r.claimed) return;
    await refreshProfile();
    play('coins');
    await modal('Daily reward', `+${r.reward} 💎  ·  🔥 ${r.streak}-day streak! Come back tomorrow for a bigger bonus.`, ['Thanks!']);
  } catch {
    /* not important enough to bother the player */
  }
}

import * as Haptics from 'expo-haptics';
import { ensureEdition } from '../services/scraper';
import * as repo from '../db/repo';
import type { ReleaseItem } from '../types';

export const tap = () => Haptics.selectionAsync().catch(() => {});
export const thump = () => Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});

export type MarkReleaseResult =
  | { ok: true }
  | { ok: false; reason: 'not_out' | 'not_found' | 'error'; message: string };

export async function markRelease(r: ReleaseItem): Promise<MarkReleaseResult> {
  try {
    await ensureEdition(r.edition_id);
    const id = await repo.findVolumeId(r.edition_id, r.number, r.title);
    if (id == null) {
      return { ok: false, reason: 'not_found', message: 'Tomo no encontrado en la ficha de la serie.' };
    }
    const nextOwned = !r.owned;
    if (nextOwned && !(await repo.isVolumeOut(id))) {
      return {
        ok: false,
        reason: 'not_out',
        message: 'Este tomo figura aún en preparación en su ficha y todavía no se puede marcar como tenido.',
      };
    }
    await repo.setVolumeFlag(id, 'owned', nextOwned);
    return { ok: true };
  } catch (e) {
    return { ok: false, reason: 'error', message: e instanceof Error ? e.message : String(e) };
  }
}

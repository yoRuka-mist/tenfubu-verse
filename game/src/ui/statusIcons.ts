import type { ClassType } from '../core/types';
import { getUiAssetUrl } from '../components/GorgeousBadges';

// リーダーとフォロワーに付いた効果の紋章。絵は public/ui/status/（元の絵と指示文は docs/v2/art/ui_status/）
export type StatusIconId = 'hamu_storm' | 'hamu_king' | 'guts' | 'cap' | 'double' | 'curse' | 'shield' | 'fortress' | 'drain';

export const statusIconUrl = (id: StatusIconId): string => getUiAssetUrl(`/ui/status/${id}.webp`);
/** リーダースキルの紋章。効果が決まっていないクラスには絵が無い */
export const leaderSkillIconUrl = (cls: ClassType): string => getUiAssetUrl(`/ui/status/skill_${cls.toLowerCase()}.webp`);

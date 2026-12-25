import { Box, Cloud, Eye, FileText, Landmark, Laptop, Link2, Lock, LockOpen, Mail, Sparkles, TrendingDown, Undo2, Users, type LucideIcon } from 'lucide-react';
import type { FactIcon } from '@/lib/theme-facts';

/** The facts file names an icon by what it means; this is the picture for each. */
export const FACT_ICONS: Record<FactIcon, LucideIcon> = {
  backup: Undo2, box: Box, 'broken-lock': LockOpen, cloud: Cloud, down: TrendingDown, eye: Eye, landmark: Landmark, laptop: Laptop, link: Link2, lock: Lock, mail: Mail, page: FileText, people: Users, spark: Sparkles,
};

import { Atom, Box, Cloud, Cog, Cpu, Eye, Factory, FileText, Landmark, Laptop, Lightbulb, Link2, Lock, LockOpen, Mail, Sparkles, TrendingDown, Undo2, Users, X, type LucideIcon } from 'lucide-react';
import type { FactIcon } from '@/lib/theme-facts';

/** The facts file names an icon by what it means; this is the picture for each. */
export const FACT_ICONS: Record<FactIcon, LucideIcon> = {
  atom: Atom, backup: Undo2, box: Box, 'broken-lock': LockOpen, bulb: Lightbulb, chip: Cpu, cloud: Cloud, cog: Cog, cross: X, down: TrendingDown, eye: Eye, factory: Factory, landmark: Landmark, laptop: Laptop, link: Link2, lock: Lock, mail: Mail, page: FileText, people: Users, spark: Sparkles,
};

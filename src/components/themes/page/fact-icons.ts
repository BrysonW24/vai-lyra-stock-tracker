import { Atom, AudioLines, Bot, Box, CalendarDays, Car, CircleHelp, Clock, Cloud, Cog, Cpu, Disc3, Eye, Factory, FileText, Globe, Landmark, Laptop, Lightbulb, Link2, Lock, LockOpen, Mail, MemoryStick, Pencil, Plus, Sparkles, Stethoscope, ToggleRight, TrendingDown, TrendingUp, TriangleAlert, Truck, Undo2, Users, X, type LucideIcon } from 'lucide-react';
import type { FactIcon } from '@/lib/theme-facts';

/** The facts file names an icon by what it means; this is the picture for each. */
export const FACT_ICONS: Record<FactIcon, LucideIcon> = {
  atom: Atom, backup: Undo2, box: Box, 'broken-lock': LockOpen, bulb: Lightbulb, calendar: CalendarDays, car: Car, chip: Cpu, clock: Clock, cloud: Cloud, cog: Cog, cross: X, disc: Disc3, down: TrendingDown, eye: Eye, factory: Factory, globe: Globe, landmark: Landmark, laptop: Laptop, link: Link2, lock: Lock, mail: Mail, medical: Stethoscope, memory: MemoryStick, page: FileText, pen: Pencil, people: Users, plus: Plus, robot: Bot, spark: Sparkles, switch: ToggleRight, truck: Truck, unknown: CircleHelp, up: TrendingUp, warning: TriangleAlert, wave: AudioLines,
};

import { Bell, Bookmark, Check, Clock, File, Gauge, GitCompare, Heart, ListFilter, Search, Send, Sparkles, TrendingUp, type LucideIcon } from 'lucide-react';
import type { TileGroup } from '@/components/ScreenKit';

/** Each group's picture and tile colour, as the drawings have them. */
export const LOOK: Record<string, { icon: LucideIcon; tile: TileGroup }> = {
  reads: { icon: Bookmark, tile: 'learn' },
  first: { icon: ListFilter, tile: 'desk' },
  models: { icon: Sparkles, tile: 'desk' },
  after: { icon: Check, tile: 'discover' },
  speaks: { icon: Send, tile: 'practice' },
  night: { icon: Clock, tile: 'research' },
  keeps: { icon: File, tile: 'desk' },
  watches: { icon: Gauge, tile: 'discover' },
  answer: { icon: Search, tile: 'desk' },
  explain: { icon: Bookmark, tile: 'learn' },
  compare: { icon: GitCompare, tile: 'research' },
  find: { icon: TrendingUp, tile: 'discover' },
  warn: { icon: Bell, tile: 'practice' },
  log: { icon: File, tile: 'desk' },
  remember: { icon: Heart, tile: 'research' },
  act: { icon: Check, tile: 'discover' },
};

export const MAP = '/transparency';
export const PARTS_AT = '/transparency/parts';
export const CAN_DO_AT = '/transparency/can-do';
export const BUILT_FIRST = '/transparency/built-first';
export const ROUTES_AT = '/transparency/routes';
export const MODELS_AT = '/transparency/models';
export const TESTS_AT = '/transparency/tests';
export const LIMITS_AT = '/transparency/limits';
export const RULES = '/transparency/rules';

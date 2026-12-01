import {
  BarChart3,
  BookOpen,
  ChartColumn,
  Compass,
  ExternalLink,
  FileSearch,
  Gem,
  Globe,
  KeyRound,
  Languages,
  Link2,
  Map,
  Radar,
  ScanSearch,
  Search,
  Sparkles,
  Swords,
  Target,
  TrendingUp,
  Wrench,
  Waypoints,
  type LucideIcon,
} from 'lucide-react'

const ICON_MAP: Record<string, LucideIcon> = {
  languages: Languages,
  waypoints: Waypoints,
  'trending-up': TrendingUp,
  gem: Gem,
  'chart-column': ChartColumn,
  swords: Swords,
  'scan-search': ScanSearch,
  sparkles: Sparkles,
  globe: Globe,
  radar: Radar,
  link: Link2,
  search: Search,
  compass: Compass,
  wrench: Wrench,
  'book-open': BookOpen,
  'external-link': ExternalLink,
  'bar-chart-3': BarChart3,
  'file-search': FileSearch,
  'key-round': KeyRound,
  map: Map,
  target: Target,
}

export const ICON_OPTIONS = Object.keys(ICON_MAP)

export function resolveIcon(name: string): LucideIcon {
  return ICON_MAP[name] ?? Link2
}

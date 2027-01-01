/**
 * 快捷链接面板
 *
 * 6 个 Steam 官方页面快捷入口
 */

import { motion } from 'motion/react';
import { Link2, ExternalLink } from 'lucide-react';
import { cn } from '../../lib/utils';

export interface QuickLink {
  label: string;
  url: string;
  external?: boolean;
}

export function buildSteamProfileLinks(steamId?: string, profileUrl?: string): QuickLink[] {
  const base = profileUrl || (steamId ? `https://steamcommunity.com/profiles/${steamId}/` : '#');
  return [
    { label: '个人主页', url: base, external: true },
    { label: '库存', url: `${base}inventory/`, external: true },
    { label: '勋章', url: `${base}badges/`, external: true },
    { label: '游戏库', url: `${base}games/`, external: true },
    { label: '好友', url: `${base}friends/`, external: true },
    { label: '评测', url: 'https://steamcommunity.com/my/recommended/', external: true },
  ];
}

export function QuickLinksPanel({ links, className }: { links: QuickLink[]; className?: string }) {
  return (
    <div className={cn('rounded-xl border border-border/50 bg-card p-3', className)}>
      <div className="mb-2 flex items-center gap-1.5 text-sm font-semibold">
        <Link2 size={14} className="text-violet-300" />
        快捷链接
      </div>
      <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
        {links.map((link) => (
          <motion.a
            key={link.label}
            href={link.url}
            target="_blank"
            rel="noopener noreferrer"
            whileHover={{ y: -1 }}
            transition={{ duration: 0.15 }}
            className="group flex items-center justify-center gap-1 rounded-md border border-white/5 bg-white/[0.02] px-2 py-1.5 text-center text-xs text-white/80 transition-all hover:border-violet-500/30 hover:bg-violet-500/10 hover:text-white"
          >
            {link.label}
            {link.external && (
              <ExternalLink
                size={9}
                className="opacity-0 transition-opacity group-hover:opacity-70"
              />
            )}
          </motion.a>
        ))}
      </div>
    </div>
  );
}

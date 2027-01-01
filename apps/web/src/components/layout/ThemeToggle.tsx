import { Sun, Moon, Monitor, Check } from 'lucide-react';
import * as DropdownMenu from '@radix-ui/react-dropdown-menu';
import { useSettingsStore } from '../../store';

const THEME_OPTIONS = [
  { value: 'light' as const, label: '浅色', icon: Sun },
  { value: 'dark' as const, label: '深色', icon: Moon },
  { value: 'system' as const, label: '跟随系统', icon: Monitor },
];

export function ThemeToggle() {
  const settings = useSettingsStore((s) => s.settings);
  const updateSettings = useSettingsStore((s) => s.updateSettings);
  const theme = settings.ui.theme;

  const CurrentIcon =
    theme === 'light' ? Sun : theme === 'dark' ? Moon : Monitor;

  const handleSelect = (value: 'light' | 'dark' | 'system') => {
    updateSettings({
      ui: { ...settings.ui, theme: value },
    });
  };

  return (
    <DropdownMenu.Root>
      <DropdownMenu.Trigger asChild>
        <button
          className="flex h-8 w-8 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
          aria-label="切换主题"
        >
          <CurrentIcon size={18} />
        </button>
      </DropdownMenu.Trigger>

      <DropdownMenu.Portal>
        <DropdownMenu.Content
          className="z-50 min-w-[150px] rounded-xl border border-border bg-card-solid p-1.5 shadow-xl"
          sideOffset={8}
          align="end"
        >
          {THEME_OPTIONS.map((opt) => (
            <DropdownMenu.Item
              key={opt.value}
              className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-2 text-sm text-foreground outline-none transition-colors hover:bg-accent"
              onSelect={() => handleSelect(opt.value)}
            >
              <opt.icon size={15} />
              <span className="flex-1">{opt.label}</span>
              {theme === opt.value && (
                <Check size={14} className="text-primary" />
              )}
            </DropdownMenu.Item>
          ))}
        </DropdownMenu.Content>
      </DropdownMenu.Portal>
    </DropdownMenu.Root>
  );
}

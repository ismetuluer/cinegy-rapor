import React, { useState } from 'react';
import { Search, SlidersHorizontal } from 'lucide-react';
import type { DashboardResponse, PersonGroup } from '../types';

export const ALL_SEARCH_DROPLETS = [
  { id: 'Kişiler', color: 'red' },
  { id: 'Programlar', color: 'indigo' },
  { id: 'Konuklar', color: 'amber' },
  { id: 'Şehirler', color: 'blue' },
  { id: 'Gruplar', color: 'green' },
  { id: 'Röportajlar', color: 'teal' },
] as const;

interface LiquidSearchProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  search: string;
  onSearchChange: (val: string) => void;
  enabledDroplets: string[];
  onSaveDroplets: (next: string[]) => void;
  dashboard: DashboardResponse | null;
  groups: PersonGroup[];
  onQuickPreviewPerson: (name: string) => void;
  onSelectProgramView: (searchTerm: string) => void;
  onSelectGroup: (groupId: number) => void;
  onSelectCategory: (catId: string) => void;
}

export const LiquidSearch: React.FC<LiquidSearchProps> = ({
  inputRef,
  search,
  onSearchChange,
  enabledDroplets,
  onSaveDroplets,
  dashboard,
  groups,
  onQuickPreviewPerson,
  onSelectProgramView,
  onSelectGroup,
  onSelectCategory,
}) => {
  const [activeLayer, setActiveLayer] = useState<string>('');
  const [focused, setFocused] = useState(false);
  const [configOpen, setConfigOpen] = useState(false);

  const toggleDroplet = (id: string) => {
    const exists = enabledDroplets.includes(id);
    const next = exists ? enabledDroplets.filter((d) => d !== id) : [...enabledDroplets, id];
    if (exists && activeLayer === id) setActiveLayer('');
    onSaveDroplets(next);
  };

  const q = search.trim().toLocaleLowerCase('tr-TR');
  const isOpen = (focused || activeLayer.length > 0) && (q.length > 0 || activeLayer.length > 0);

  // Gather live results across layers
  const people = dashboard?.people ?? [];
  const programs = dashboard?.programs ?? [];

  type Hit = { layer: string; title: string; sub: string; color: string; action: () => void };
  const hits: Hit[] = [];

  if (!activeLayer || activeLayer === 'Kişiler' || activeLayer === 'Konuklar' || activeLayer === 'Röportajlar') {
    for (const p of people) {
      if (activeLayer === 'Konuklar' && !p.role.includes('Konu')) continue;
      if (activeLayer === 'Röportajlar' && !p.role.includes('Röportaj')) continue;
      if (!q || p.name.toLocaleLowerCase('tr-TR').includes(q) || p.top_location.toLocaleLowerCase('tr-TR').includes(q)) {
        hits.push({
          layer: activeLayer || 'Kişiler',
          title: p.name,
          sub: `${p.top_location ? p.top_location + ' · ' : ''}${p.total} kayıt`,
          color: activeLayer === 'Konuklar' ? 'amber' : activeLayer === 'Röportajlar' ? 'teal' : 'red',
          action: () => {
            onQuickPreviewPerson(p.name);
            setFocused(false);
            setActiveLayer('');
          },
        });
      }
      if (hits.length >= 6) break;
    }
  }

  if (!activeLayer || activeLayer === 'Programlar') {
    let added = 0;
    for (const pr of programs) {
      const hay = `${pr.presenter} ${pr.program_name}`.toLocaleLowerCase('tr-TR');
      if (!q || hay.includes(q)) {
        hits.push({
          layer: 'Programlar',
          title: `${pr.presenter} · ${pr.program_name}`,
          sub: `${pr.broadcasts} yayın · ${pr.live_count} canlı bağlantı`,
          color: 'indigo',
          action: () => {
            onSelectProgramView(pr.presenter);
            setFocused(false);
            setActiveLayer('');
          },
        });
        added++;
        if (added >= 4) break;
      }
    }
  }

  if (!activeLayer || activeLayer === 'Gruplar') {
    for (const g of groups) {
      if (!q || g.name.toLocaleLowerCase('tr-TR').includes(q)) {
        hits.push({
          layer: 'Gruplar',
          title: g.name,
          sub: `${g.members.length} kişi tanımlı`,
          color: 'green',
          action: () => {
            onSelectGroup(g.id);
            setFocused(false);
            setActiveLayer('');
          },
        });
      }
    }
  }

  if (activeLayer === 'Şehirler') {
    const locCounts = new Map<string, number>();
    for (const p of people) {
      if (!p.top_location) continue;
      locCounts.set(p.top_location, (locCounts.get(p.top_location) || 0) + p.total);
    }
    Array.from(locCounts.entries())
      .sort((a, b) => b[1] - a[1])
      .filter(([loc]) => !q || loc.toLocaleLowerCase('tr-TR').includes(q))
      .slice(0, 6)
      .forEach(([loc, cnt]) => {
        hits.push({
          layer: 'Şehirler',
          title: loc,
          sub: `${cnt} kayıt`,
          color: 'blue',
          action: () => {
            onSearchChange(loc);
            setFocused(false);
            setActiveLayer('');
          },
        });
      });
  }

  return (
    <div className="flex flex-wrap items-start gap-2 flex-1 min-w-[260px]">
      {/* Liquid Glass Search Shell with interruptible downward expansion */}
      <div className="glass-chrome rounded-2xl flex-1 min-w-[240px] overflow-hidden relative">
        <div className="px-3.5 py-2.5 flex items-center gap-2.5">
          <Search className="w-4 h-4 c-3 shrink-0" />
          <input
            ref={inputRef}
            value={search}
            onFocus={() => setFocused(true)}
            onBlur={() => setTimeout(() => setFocused(false), 180)}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Kişi, sunucu, program, şehir ara (Ctrl+K)..."
            className="flex-1 bg-transparent text-sm c-1 outline-none"
          />
          {activeLayer && (
            <span
              className="px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0"
              style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}
            >
              {activeLayer}
            </span>
          )}
          {(search || activeLayer) && (
            <button
              onClick={() => {
                onSearchChange('');
                setActiveLayer('');
              }}
              className="text-xs c-3 hover:c-1 cursor-pointer shrink-0"
            >
              Temizle
            </button>
          )}
        </div>

        {/* Interruptible Multi-Layer Results Panel (always mounted!) */}
        <div className={`interrupt-expand ${isOpen ? 'open' : ''}`}>
          <div className="border-t b-hair px-3 py-2.5 space-y-1.5 max-h-64 overflow-y-auto scroll-clean">
            {hits.length === 0 ? (
              <div className="text-xs c-3 py-3 text-center">
                {activeLayer === 'Konuklar'
                  ? 'Konukları görmek için Stüdyo Konukları kategorisine geçebilirsiniz'
                  : 'Eşleşen sonuç bulunamadı'}
                {activeLayer === 'Konuklar' && (
                  <button
                    onMouseDown={() => {
                      onSelectCategory('konuk');
                      setActiveLayer('');
                    }}
                    className="block mx-auto mt-1.5 text-xs font-semibold cursor-pointer"
                    style={{ color: 'var(--blue)' }}
                  >
                    Stüdyo Konuklarına Geç →
                  </button>
                )}
              </div>
            ) : (
              hits.slice(0, 8).map((h, i) => (
                <button
                  key={`${h.layer}-${h.title}-${i}`}
                  onMouseDown={(e) => {
                    e.preventDefault();
                    h.action();
                  }}
                  className="lg-specular w-full px-3 py-2 rounded-xl app-card flex items-center justify-between gap-3 text-left cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-2 h-2 rounded-full shrink-0"
                      style={{ background: `var(--${h.color})` }}
                    />
                    <div className="min-w-0">
                      <div className="text-xs font-semibold c-1 truncate">{h.title}</div>
                      <div className="text-[11px] c-3 truncate">{h.sub}</div>
                    </div>
                  </div>
                  <span className="text-[11px] font-medium shrink-0" style={{ color: 'var(--blue)' }}>
                    {h.layer} →
                  </span>
                </button>
              ))
            )}
          </div>
        </div>
      </div>

      {/* User-Customizable Search Droplets + Customize Trigger */}
      <div className="flex items-center gap-1.5 flex-wrap pt-0.5">
        {ALL_SEARCH_DROPLETS.filter((d) => enabledDroplets.includes(d.id)).map((d) => {
          const sel = activeLayer === d.id;
          return (
            <button
              key={d.id}
              onClick={() => {
                if (d.id === 'Konuklar') onSelectCategory('konuk');
                else if (d.id === 'Röportajlar') onSelectCategory('roportaj');
                setActiveLayer((cur) => (cur === d.id ? '' : d.id));
                inputRef.current?.focus();
              }}
              className={`lg-specular glass-chrome rounded-2xl px-3 py-2 text-xs font-medium flex items-center gap-1.5 cursor-pointer ${
                sel ? 'ring-2 ring-[var(--blue)] c-1' : 'c-1'
              }`}
            >
              <span className="w-2 h-2 rounded-full" style={{ background: `var(--${d.color})` }} />
              <span>{d.id}</span>
            </button>
          );
        })}

        {/* Droplet Configurator Popover */}
        <div className="relative">
          <button
            onClick={() => setConfigOpen((o) => !o)}
            data-tip="Arama yanında hangi damlacıkların görüneceğini seçin veya hepsini gizleyin"
            data-tip-pos="bottom"
            className="lg-specular p-2.5 rounded-2xl app-subtle c-2 hover:c-1 cursor-pointer"
          >
            <SlidersHorizontal className="w-3.5 h-3.5" />
          </button>
          {configOpen && (
            <div className="fixed inset-0 z-40" onClick={() => setConfigOpen(false)} />
          )}
          <div
            className={`interrupt-popover glass-chrome absolute right-0 top-[calc(100%+8px)] w-60 rounded-2xl p-2.5 z-50 space-y-1 ${
              configOpen ? 'open' : ''
            }`}
          >
            <div className="px-2 py-1 text-[11px] font-semibold c-3">Arama Damlacıkları</div>
            {ALL_SEARCH_DROPLETS.map((d) => {
              const on = enabledDroplets.includes(d.id);
              return (
                <button
                  key={d.id}
                  onClick={() => toggleDroplet(d.id)}
                  className={`w-full px-2.5 py-1.5 rounded-xl flex items-center justify-between text-xs cursor-pointer ${
                    on ? 'app-card font-medium c-1' : 'c-2 hover:c-1'
                  }`}
                >
                  <span className="flex items-center gap-2">
                    <span className="w-2 h-2 rounded-full" style={{ background: `var(--${d.color})` }} />
                    <span>{d.id}</span>
                  </span>
                  <span style={{ color: 'var(--blue)' }}>{on ? '✓' : '+'}</span>
                </button>
              );
            })}
            <div className="pt-1.5 mt-1 border-t b-hair flex items-center justify-between px-1 text-[11px]">
              <button
                onClick={() => {
                  setActiveLayer('');
                  onSaveDroplets([]);
                }}
                className="c-3 hover:c-1 cursor-pointer"
              >
                Hepsini Gizle
              </button>
              <button
                onClick={() => onSaveDroplets(['Kişiler', 'Programlar', 'Konuklar'])}
                className="font-medium cursor-pointer"
                style={{ color: 'var(--blue)' }}
              >
                Varsayılan
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

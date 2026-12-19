import React, { useEffect, useMemo, useRef, useState } from 'react';
import { MapPin, Mic, Radio, Search, Tag, Tv, Users, X } from 'lucide-react';
import type { DashboardResponse, PersonGroup } from '../types';

export const ALL_SEARCH_DROPLETS = [
  { id: 'Kişiler', color: 'red', icon: Radio },
  { id: 'Programlar', color: 'indigo', icon: Tv },
  { id: 'Konuklar', color: 'amber', icon: Users },
  { id: 'Şehirler', color: 'blue', icon: MapPin },
  { id: 'Gruplar', color: 'green', icon: Tag },
  { id: 'Röportajlar', color: 'teal', icon: Mic },
] as const;

interface LiquidSearchProps {
  inputRef: React.RefObject<HTMLInputElement | null>;
  search: string;
  onSearchChange: (val: string) => void;
  enabledDroplets: string[];
  dashboard: DashboardResponse | null;
  groups: PersonGroup[];
  onQuickPreviewPerson: (name: string) => void;
  onSelectProgramView: (searchTerm: string) => void;
  onSelectGroup: (groupId: number) => void;
  onSelectCategory: (catId: string) => void;
}

interface SearchHit {
  layer: string;
  title: string;
  sub: string;
  color: string;
  action: () => void;
}

/**
 * Faithful GlassSearch inspired by liquidglass.onemorethink.dev/tr/docs/search:
 *  - Empty resting: one clean spacious glass pill
 *  - Empty focused/hovered: circular icon-only layer droplets smoothly bud off the right end
 *  - Typing: droplets melt back into the field, inline ghost completion (Tab / ->),
 *    and the pill expands downward into one unified glass body with answering layer chips
 *    and keyboard navigation (ArrowUp / ArrowDown / Enter / Esc / Backspace).
 */
export const LiquidSearch: React.FC<LiquidSearchProps> = ({
  inputRef,
  search,
  onSearchChange,
  enabledDroplets,
  dashboard,
  groups,
  onQuickPreviewPerson,
  onSelectProgramView,
  onSelectGroup,
  onSelectCategory,
}) => {
  const [activeLayer, setActiveLayer] = useState<string>('');
  const [focused, setFocused] = useState(false);
  const [hovered, setHovered] = useState(false);
  const [dropletsOut, setDropletsOut] = useState(false);
  const [highlightIdx, setHighlightIdx] = useState(0);
  const [chipFilter, setChipFilter] = useState<string>('');
  const wrapRef = useRef<HTMLDivElement>(null);

  const q = search.trim();
  const ql = q.toLocaleLowerCase('tr-TR');

  // Bud circular icon droplets off right end after a gentle idle pause when empty & hovered/focused
  useEffect(() => {
    if (q.length > 0 || activeLayer.length > 0 || enabledDroplets.length === 0) {
      setDropletsOut(false);
      return;
    }
    if (!focused && !hovered) {
      setDropletsOut(false);
      return;
    }
    const timer = setTimeout(() => setDropletsOut(true), 240);
    return () => clearTimeout(timer);
  }, [focused, hovered, q, activeLayer, enabledDroplets.length]);

  // Close on outside pointer down
  useEffect(() => {
    const onDown = (e: PointerEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setFocused(false);
      }
    };
    window.addEventListener('pointerdown', onDown);
    return () => window.removeEventListener('pointerdown', onDown);
  }, []);

  const allHits = useMemo<SearchHit[]>(() => {
    const people = dashboard?.people ?? [];
    const programs = dashboard?.programs ?? [];
    const out: SearchHit[] = [];

    const want = (layer: string) => (!activeLayer || activeLayer === layer);

    if (want('Kişiler') || want('Konuklar') || want('Röportajlar')) {
      for (const p of people) {
        if (activeLayer === 'Konuklar' && !p.role.includes('Konu')) continue;
        if (activeLayer === 'Röportajlar' && !p.role.includes('Röportaj')) continue;
        if (!ql || p.name.toLocaleLowerCase('tr-TR').includes(ql) || p.top_location.toLocaleLowerCase('tr-TR').includes(ql)) {
          const lyr = activeLayer || (p.role.includes('Konu') ? 'Konuklar' : p.role.includes('Röportaj') ? 'Röportajlar' : 'Kişiler');
          out.push({
            layer: lyr,
            title: p.name,
            sub: `${p.top_location ? p.top_location + ' · ' : ''}${p.total} kayıt`,
            color: lyr === 'Konuklar' ? 'amber' : lyr === 'Röportajlar' ? 'teal' : 'red',
            action: () => {
              onQuickPreviewPerson(p.name);
              setFocused(false);
              setActiveLayer('');
            },
          });
        }
        if (out.length >= 10) break;
      }
    }

    if (want('Programlar')) {
      let added = 0;
      for (const pr of programs) {
        const hay = `${pr.presenter} ${pr.program_name}`.toLocaleLowerCase('tr-TR');
        if (!ql || hay.includes(ql)) {
          out.push({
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
          if (added >= 6) break;
        }
      }
    }

    if (want('Gruplar')) {
      for (const g of groups) {
        if (!ql || g.name.toLocaleLowerCase('tr-TR').includes(ql)) {
          out.push({
            layer: 'Gruplar',
            title: g.name,
            sub: `${g.members.length} üye`,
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

    if (want('Şehirler')) {
      const locs = new Map<string, number>();
      for (const p of people) {
        if (p.top_location) locs.set(p.top_location, (locs.get(p.top_location) || 0) + p.total);
      }
      Array.from(locs.entries())
        .sort((a, b) => b[1] - a[1])
        .filter(([loc]) => !ql || loc.toLocaleLowerCase('tr-TR').includes(ql))
        .slice(0, 6)
        .forEach(([loc, cnt]) => {
          out.push({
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

    return out;
  }, [dashboard, groups, activeLayer, ql, onQuickPreviewPerson, onSelectProgramView, onSelectGroup, onSearchChange]);

  const answeringLayers = useMemo(() => {
    const s = new Set<string>();
    allHits.forEach((h) => s.add(h.layer));
    return Array.from(s);
  }, [allHits]);

  const visibleHits = useMemo(() => {
    if (!chipFilter) return allHits.slice(0, 8);
    return allHits.filter((h) => h.layer === chipFilter).slice(0, 8);
  }, [allHits, chipFilter]);

  useEffect(() => {
    setHighlightIdx(0);
    if (chipFilter && !answeringLayers.includes(chipFilter)) {
      setChipFilter('');
    }
  }, [q, activeLayer, answeringLayers, chipFilter]);

  // Inline ghost completion (matches prefix of top hit)
  const ghostCompletion = useMemo(() => {
    if (!q || visibleHits.length === 0) return null;
    const top = visibleHits[0];
    if (top.title.toLocaleLowerCase('tr-TR').startsWith(ql) && top.title.length > q.length) {
      return { remainder: top.title.slice(q.length), full: top.title, layer: top.layer };
    }
    return null;
  }, [q, ql, visibleHits]);

  const resultsOpen = focused && (q.length > 0 || activeLayer.length > 0);
  const visibleDropletDefs = ALL_SEARCH_DROPLETS.filter((d) => enabledDroplets.includes(d.id)).slice(0, 4);

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Backspace' && q === '' && activeLayer) {
      setActiveLayer('');
      return;
    }
    if ((e.key === 'Tab' || e.key === 'ArrowRight') && ghostCompletion) {
      e.preventDefault();
      onSearchChange(ghostCompletion.full);
      return;
    }
    if (e.key === 'ArrowDown' && visibleHits.length > 0) {
      e.preventDefault();
      setHighlightIdx((i) => (i + 1) % visibleHits.length);
      return;
    }
    if (e.key === 'ArrowUp' && visibleHits.length > 0) {
      e.preventDefault();
      setHighlightIdx((i) => (i - 1 + visibleHits.length) % visibleHits.length);
      return;
    }
    if (e.key === 'Enter' && visibleHits[highlightIdx]) {
      e.preventDefault();
      visibleHits[highlightIdx].action();
      return;
    }
    if (e.key === 'Escape') {
      if (q || activeLayer) {
        onSearchChange('');
        setActiveLayer('');
      } else {
        setFocused(false);
        inputRef.current?.blur();
      }
    }
  };

  return (
    <div
      ref={wrapRef}
      onMouseEnter={() => setHovered(true)}
      onMouseLeave={() => setHovered(false)}
      className="flex items-start gap-1.5 flex-1 min-w-[260px] relative"
    >
      {/* Unified Liquid Glass Search Pill (grows down into results as ONE glass body, zero layout shift) */}
      <div className="relative flex-1 min-w-[200px] h-10">
        <div className="glass-chrome rounded-2xl absolute inset-x-0 top-0 z-40 transition-shadow">
        <div className="px-3.5 h-10 flex items-center gap-2.5 relative">
          <Search className="w-4 h-4 c-3 shrink-0" />

          {activeLayer && (
            <button
              onClick={() => setActiveLayer('')}
              className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg text-[11px] font-semibold shrink-0 cursor-pointer"
              style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}
            >
              <span>{activeLayer}</span>
              <X className="w-3 h-3" />
            </button>
          )}

          <div className="relative flex-1 min-w-0 flex items-center">
            <input
              ref={inputRef}
              value={search}
              onFocus={() => setFocused(true)}
              onChange={(e) => onSearchChange(e.target.value)}
              onKeyDown={handleKeyDown}
              placeholder={activeLayer ? `${activeLayer} içinde ara` : 'Ara'}
              aria-label="Ara"
              className="w-full bg-transparent text-sm c-1 outline-none relative z-10"
            />
            {ghostCompletion && (
              <div className="absolute inset-0 flex items-center pointer-events-none text-sm whitespace-pre overflow-hidden">
                <span className="invisible">{search}</span>
                <span className="c-3 opacity-65">{ghostCompletion.remainder}</span>
                <span className="text-[11px] c-3 opacity-55 ml-2">{ghostCompletion.layer}</span>
              </div>
            )}
          </div>

          {(search || activeLayer) && (
            <button
              onClick={() => {
                onSearchChange('');
                setActiveLayer('');
                inputRef.current?.focus();
              }}
              aria-label="Temizle"
              className="p-1 rounded-lg c-3 hover:c-1 cursor-pointer shrink-0"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {/* Seamless Downward Growth into Results inside the SAME Glass Surface */}
        <div className={`interrupt-expand ${resultsOpen ? 'open' : ''}`}>
          <div className="min-h-0 overflow-hidden">
            <div className="border-t b-hair px-3 py-2.5 space-y-2 max-h-72 overflow-y-auto scroll-clean">
            {/* Answering Layer Filter Chips (only shown when >1 layer answered) */}
            {answeringLayers.length > 1 && !activeLayer && (
              <div className="flex items-center gap-1.5 flex-wrap pb-1">
                <button
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setChipFilter('');
                  }}
                  className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                    !chipFilter ? 'app-card c-1' : 'c-3 hover:c-1'
                  }`}
                >
                  Tümü
                </button>
                {answeringLayers.map((lyr) => (
                  <button
                    key={lyr}
                    onMouseDown={(e) => {
                      e.preventDefault();
                      setChipFilter((cur) => (cur === lyr ? '' : lyr));
                    }}
                    className={`px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer ${
                      chipFilter === lyr ? 'app-card c-1' : 'c-3 hover:c-1'
                    }`}
                  >
                    {lyr}
                  </button>
                ))}
              </div>
            )}

            {visibleHits.length === 0 ? (
              <div className="text-xs c-3 py-3 text-center">
                Eşleşen kayıt bulunamadı
                {activeLayer === 'Konuklar' && (
                  <button
                    onMouseDown={(e) => {
                      e.preventDefault();
                      onSelectCategory('konuk');
                      setActiveLayer('');
                      setFocused(false);
                    }}
                    className="block mx-auto mt-1.5 text-xs font-medium cursor-pointer"
                    style={{ color: 'var(--blue)' }}
                  >
                    Stüdyo Konuklarına Geç →
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-1">
                {visibleHits.map((h, idx) => {
                  const hi = idx === highlightIdx;
                  return (
                    <button
                      key={`${h.layer}-${h.title}-${idx}`}
                      onMouseEnter={() => setHighlightIdx(idx)}
                      onMouseDown={(e) => {
                        e.preventDefault();
                        h.action();
                      }}
                      className={`w-full px-3 py-2 rounded-xl flex items-center justify-between gap-3 text-left transition-colors cursor-pointer ${
                        hi ? 'app-card' : 'hover:app-subtle'
                      }`}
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
                      <span className="text-[11px] c-3 shrink-0">{h.layer}</span>
                    </button>
                  );
                })}
              </div>
            )}
            </div>
          </div>
        </div>
        </div>
      </div>

      {/* Circular Icon-Only Liquid Droplets: bud off when empty & focused/hovered, melt back in when typing! */}
      {visibleDropletDefs.length > 0 && (
        <div
          className="flex items-center overflow-hidden transition-all duration-300"
          style={{
            gap: dropletsOut ? '6px' : '0px',
            maxWidth: dropletsOut ? `${visibleDropletDefs.length * 46}px` : '0px',
            opacity: dropletsOut ? 1 : 0,
            pointerEvents: dropletsOut ? 'auto' : 'none',
          }}
        >
          {visibleDropletDefs.map((d) => {
            const Icon = d.icon;
            return (
              <button
                key={d.id}
                onClick={() => {
                  if (d.id === 'Konuklar') onSelectCategory('konuk');
                  else if (d.id === 'Röportajlar') onSelectCategory('roportaj');
                  setActiveLayer(d.id);
                  setFocused(true);
                  inputRef.current?.focus();
                }}
                aria-label={d.id}
                title={d.id}
                className="lg-specular glass-chrome w-10 h-10 rounded-full flex items-center justify-center shrink-0 cursor-pointer"
                style={{ color: `var(--${d.color})` }}
              >
                <Icon className="w-4 h-4" strokeWidth={1.85} />
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};

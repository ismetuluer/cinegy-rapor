import React, { useEffect, useState, useCallback } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { Glass, SegmentedControl, Switch, Spinner } from 'glisse';
import {
  Radio,
  Users,
  Phone,
  Mic,
  Camera,
  Tv,
  FolderOpen,
  Upload,
  FileSpreadsheet,
  Settings,
  Database,
  ChevronLeft,
  ChevronRight,
  ChevronDown,
  Search,
  Home,
  ShieldCheck,
  Tag,
  Trash2,
  Check,
  Sun,
  Moon,
  Plus,
} from 'lucide-react';
import { api } from './api';
import { InteractiveChart, MONTHS, MONTHS_SHORT, type ChartKind } from './components/Charts';
import type {
  AppSettings,
  ArchivePack,
  CameraEntry,
  ChannelConfig,
  ClipRecord,
  DashboardQuery,
  DashboardResponse,
  PersonDetailResponse,
  PersonGroup,
} from './types';

type Screen = 'wizard' | 'home' | 'detail' | 'groups' | 'database' | 'settings';
type SettingsTab = 'kanallar' | 'kameralar' | 'excel' | 'yedek';

const CATEGORY_META: Record<
  string,
  { title: string; sub: string; color: string; icon: React.ReactNode }
> = {
  canli: {
    title: 'Canlı Bağlantılar',
    sub: 'Yayın içi canlı muhabir bağlantıları',
    color: 'red',
    icon: <Radio className="w-5 h-5" strokeWidth={1.75} />,
  },
  sunucu: {
    title: 'Sunucu & Programlar',
    sub: 'Sunucu adı, program ve yayın süresi',
    color: 'indigo',
    icon: <Tv className="w-5 h-5" strokeWidth={1.75} />,
  },
  konuk: {
    title: 'Stüdyo Konukları',
    sub: 'Stüdyo ve canlı bağlantı konukları',
    color: 'amber',
    icon: <Users className="w-5 h-5" strokeWidth={1.75} />,
  },
  roportaj: {
    title: 'Yakın Plan Röportaj',
    sub: 'Saha ve özel röportaj kayıtları',
    color: 'blue',
    icon: <Mic className="w-5 h-5" strokeWidth={1.75} />,
  },
  telefon: {
    title: 'Telefon Bağlantısı',
    sub: 'Son dakika canlı telefon yayınları',
    color: 'green',
    icon: <Phone className="w-5 h-5" strokeWidth={1.75} />,
  },
  mk: {
    title: 'Muhabir & Kameraman',
    sub: 'M-Muhabir ve K-Kameraman kişi dökümü',
    color: 'teal',
    icon: <Camera className="w-5 h-5" strokeWidth={1.75} />,
  },
};

function IconBadge({
  color,
  size = 'md',
  children,
}: {
  color: string;
  size?: 'sm' | 'md' | 'lg';
  children: React.ReactNode;
}) {
  const cls =
    size === 'sm'
      ? 'w-7 h-7 rounded-lg'
      : size === 'lg'
        ? 'w-14 h-14 rounded-2xl'
        : 'w-10 h-10 rounded-xl';
  return (
    <div
      className={`${cls} flex items-center justify-center shrink-0`}
      style={{ background: `var(--${color}-bg)`, color: `var(--${color})` }}
    >
      {children}
    </div>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('wizard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('kanallar');
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [toastMsg, setToastMsg] = useState('');

  // Persisted data
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [channels, setChannels] = useState<ChannelConfig[]>([]);
  const [cameras, setCameras] = useState<CameraEntry[]>([]);
  const [groups, setGroups] = useState<PersonGroup[]>([]);
  const [archives, setArchives] = useState<ArchivePack[]>([]);
  const [knownPeople, setKnownPeople] = useState<[string, string, number][]>([]);

  // Live Home Filters
  const [category, setCategory] = useState('canli');
  const [chartType, setChartType] = useState<ChartKind>('area');
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [channelMenuOpen, setChannelMenuOpen] = useState(false);

  // Query results
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [personDetail, setPersonDetail] = useState<PersonDetailResponse | null>(null);
  const [dbRecords, setDbRecords] = useState<ClipRecord[]>([]);

  // Form states
  const [selectedGroupManageId, setSelectedGroupManageId] = useState<number | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [groupPeopleSearch, setGroupPeopleSearch] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelPattern, setNewChannelPattern] = useState('');
  const [camSearch, setCamSearch] = useState('');
  const [newCamCode, setNewCamCode] = useState('');
  const [newCamLabel, setNewCamLabel] = useState('');
  const [dbSearch, setDbSearch] = useState('');
  const [dbChannelFilter, setDbChannelFilter] = useState('Tümü');

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? '' : cur)), 2800);
  }, []);

  const buildQuery = useCallback((): DashboardQuery => {
    const activeChannels = channels.filter((c) => c.active).map((c) => c.name);
    return {
      category,
      channels: activeChannels,
      year: selectedYear,
      group_id: selectedGroupId,
      search,
      hide_field_feeds: settings?.hide_field_feeds ?? true,
    };
  }, [category, channels, selectedYear, selectedGroupId, search, settings]);

  const loadMetadata = useCallback(async () => {
    const [st, ch, cam, grp, arc, people] = await Promise.all([
      api.getSettings(),
      api.listChannels(),
      api.listCameras(),
      api.listGroups(),
      api.listArchives(),
      api.listKnownPeople(),
    ]);
    setSettings(st);
    setDark(st.theme === 'dark');
    setSelectedYear(st.default_year || '2026');
    setChannels(ch);
    setCameras(cam);
    setGroups(grp);
    setArchives(arc);
    setKnownPeople(people);
    if (grp.length > 0) {
      setSelectedGroupManageId((prev) => prev ?? grp[0].id);
    }
  }, []);

  const refreshDashboard = useCallback(async () => {
    if (!settings) return;
    const res = await api.queryDashboard(buildQuery());
    setDashboard(res);
  }, [buildQuery, settings]);

  const refreshDbRecords = useCallback(async () => {
    const recs = await api.queryDatabase({
      search: dbSearch,
      channel: dbChannelFilter,
      year: selectedYear,
      limit: 250,
    });
    setDbRecords(recs);
  }, [dbSearch, dbChannelFilter, selectedYear]);

  useEffect(() => {
    loadMetadata().catch((e) => notify(String(e)));
  }, [loadMetadata, notify]);

  useEffect(() => {
    if (settings) {
      refreshDashboard().catch((e) => notify(String(e)));
    }
  }, [settings, refreshDashboard, notify]);

  useEffect(() => {
    if (screen === 'database') {
      refreshDbRecords().catch((e) => notify(String(e)));
    }
  }, [screen, refreshDbRecords, notify]);

  const handleImportPaths = useCallback(
    async (paths: string[]) => {
      if (paths.length === 0) return;
      setBusy(true);
      try {
        const res = await api.importXmls(paths);
        await loadMetadata();
        notify(
          `${res.files_processed} XML işlendi: ${res.clips_added} yeni klip, ${res.clips_skipped_duplicate} tekrar atlandı`
        );
        setScreen('home');
      } catch (e) {
        notify(`İçe aktarma hatası: ${String(e)}`);
      } finally {
        setBusy(false);
      }
    },
    [loadMetadata, notify]
  );

  // Native Tauri Drag & Drop listener
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    getCurrentWebview()
      .onDragDropEvent((event) => {
        if (event.payload.type === 'over' || event.payload.type === 'enter') {
          setDragOver(true);
        } else if (event.payload.type === 'leave') {
          setDragOver(false);
        } else if (event.payload.type === 'drop') {
          setDragOver(false);
          const paths = event.payload.paths || [];
          if (paths.length > 0) {
            handleImportPaths(paths);
          }
        }
      })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});
    return () => {
      if (unlisten) unlisten();
    };
  }, [handleImportPaths]);

  const handleOpenPerson = async (name: string) => {
    setBusy(true);
    try {
      const detail = await api.queryPersonDetail(name, buildQuery());
      setPersonDetail(detail);
      setScreen('detail');
    } catch (e) {
      notify(String(e));
    } finally {
      setBusy(false);
    }
  };

  const handleExportExcel = async (personName: string | null = null) => {
    const defaultFile = personName
      ? `${personName.replace(/\s+/g, '_')}_${selectedYear}.xlsx`
      : `Cinegy_Rapor_${selectedYear}.xlsx`;
    const savePath = await api.pickExcelSavePath(defaultFile);
    if (!savePath) return;
    setBusy(true);
    try {
      await api.exportExcel({
        output_path: savePath,
        query: buildQuery(),
        person_filter: personName,
        include_detail: settings?.include_detail_sheet ?? true,
        include_programs: category === 'sunucu',
      });
      notify('Excel raporu başarıyla kaydedildi');
    } catch (e) {
      notify(`Excel hatası: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const handleToggleTheme = async () => {
    const next = !dark;
    setDark(next);
    await api.updateSetting('theme', next ? 'dark' : 'light');
  };

  const activeChannels = channels.filter((c) => c.active);
  const channelLabel =
    activeChannels.length === 0
      ? 'Tüm Kanallar'
      : activeChannels.length === 1
        ? activeChannels[0].name
        : `${activeChannels[0].name} +${activeChannels.length - 1}`;

  const renderTopBar = () => (
    <header className="max-w-[1260px] mx-auto px-6 pt-5 pb-2 flex flex-wrap items-center justify-between gap-4">
      <button onClick={() => setScreen('home')} className="flex items-center gap-3 text-left cursor-pointer">
        <IconBadge color="red">
          <Radio className="w-5 h-5" strokeWidth={1.75} />
        </IconBadge>
        <div>
          <div className="text-base font-semibold c-1 leading-tight">Cinegy Raporlayıcı</div>
          <div className="text-xs c-3 tabular">
            {(dashboard?.total_clips_in_db ?? 0).toLocaleString('tr-TR')} kayıt · {groups.length} grup
          </div>
        </div>
      </button>

      {/* Glisse Liquid Glass Floating Navigation */}
      <Glass variant="regular" className="rounded-2xl p-1.5 flex items-center gap-1">
        {(
          [
            { id: 'home', label: 'Özet', icon: <Home className="w-3.5 h-3.5" />, color: 'blue', tip: 'Özet kartları, canlı filtreler ve grafikler' },
            { id: 'groups', label: 'Kişi Grupları', icon: <Tag className="w-3.5 h-3.5" />, color: 'indigo', tip: 'Simultane, Yurt, Şehir gibi kendi kişi gruplarınızı oluşturun' },
            { id: 'database', label: 'Veritabanı', icon: <Database className="w-3.5 h-3.5" />, color: 'teal', tip: 'Yüklü XML paketleri ve tüm yayın kayıtları' },
            { id: 'settings', label: 'Ayarlar', icon: <Settings className="w-3.5 h-3.5" />, color: 'amber', tip: 'Kanallar, otomatik kamera tablosu, Excel ve yedekleme' },
          ] as const
        ).map((item) => (
          <button
            key={item.id}
            onClick={() => {
              setScreen(item.id);
              setChannelMenuOpen(false);
            }}
            data-tip={item.tip}
            className={`inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium transition-colors cursor-pointer ${
              screen === item.id ? 'app-card c-1' : 'c-2 hover:c-1'
            }`}
          >
            <IconBadge color={item.color} size="sm">
              {item.icon}
            </IconBadge>
            <span>{item.label}</span>
          </button>
        ))}
      </Glass>

      <div className="flex items-center gap-2">
        <button
          onClick={handleToggleTheme}
          data-tip={dark ? 'Açık temaya geç' : 'Koyu temaya geç'}
          className="p-2.5 rounded-xl app-card c-2 hover:c-1 cursor-pointer"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setScreen('wizard')}
          data-tip="Yeni XML dosyası veya klasör eklemek için sihirbazı aç"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium app-card c-1 hover:opacity-85 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span className="hidden sm:inline">XML Ekle</span>
        </button>
        <button
          onClick={() => handleExportExcel(null)}
          data-tip="Aktif filtre ve gruplara göre Excel (.xlsx) indirir"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white hover:opacity-90 cursor-pointer"
          style={{ background: 'var(--blue)' }}
        >
          <FileSpreadsheet className="w-4 h-4" />
          <span>Excel İndir</span>
        </button>
      </div>
    </header>
  );

  /* ==================== SCREEN: AÇILIŞ SİHİRBAZI ==================== */
  const renderWizard = () => {
    const totalClips = dashboard?.total_clips_in_db ?? 0;
    return (
      <div className="max-w-[900px] mx-auto px-6 py-10 space-y-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <IconBadge color="red">
              <Radio className="w-5 h-5" />
            </IconBadge>
            <div>
              <div className="text-base font-semibold c-1">Cinegy Raporlayıcı</div>
              <div className="text-xs c-3">Yayın Arşivi ve Akıllı Raporlama</div>
            </div>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={handleToggleTheme}
              data-tip="Açık ve koyu tema arasında geçiş yap"
              className="p-2 rounded-xl app-card c-2 hover:c-1 cursor-pointer"
            >
              {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => setScreen('settings')}
              className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium app-card c-1 cursor-pointer"
            >
              <Settings className="w-4 h-4 c-2" />
              <span>Ayarlar</span>
            </button>
          </div>
        </div>

        <div className="text-center space-y-2 pt-2">
          <h1 className="text-3xl font-semibold m-0">XML dosyalarını bırakın veya arşivden devam edin</h1>
          <p className="text-sm c-2 m-0 max-w-xl mx-auto">
            İçeri aktarılan her XML dosyasından canlı bağlantılar, sunucu ve programlar, konuklar, röportajlar ve kamera kodları otomatik ayrıştırılır.
          </p>
        </div>

        <div
          className={`app-card rounded-3xl p-10 border-2 border-dashed text-center space-y-5 transition-all ${
            dragOver ? 'scale-[1.01]' : ''
          }`}
          style={{ borderColor: dragOver ? 'var(--green)' : 'var(--blue)' }}
        >
          <div className="flex justify-center">
            <IconBadge color="blue" size="lg">
              {busy ? <Spinner size="lg" /> : <Upload className="w-7 h-7" />}
            </IconBadge>
          </div>
          <div className="space-y-1">
            <div className="text-lg font-semibold c-1">
              {dragOver
                ? 'Bırakın, dosyalar içeri aktarılıyor'
                : 'XML dosyalarını veya klasörünü bu pencereye sürükleyin'}
            </div>
            <div className="text-xs c-3">
              Aynı klip birden fazla XML içinde geçse bile veritabanı otomatik tekrarsız saklar
            </div>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
            <button
              disabled={busy}
              onClick={async () => handleImportPaths(await api.pickXmlFiles())}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer hover:opacity-90"
              style={{ background: 'var(--blue)' }}
            >
              <Upload className="w-4 h-4" />
              <span>XML Dosyası Seç</span>
            </button>
            <button
              disabled={busy}
              onClick={async () => handleImportPaths(await api.pickXmlFolder())}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium app-subtle c-1 cursor-pointer hover:opacity-85"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Klasör Seç (Toplu)</span>
            </button>
          </div>
        </div>

        {totalClips > 0 && (
          <div className="app-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <IconBadge color="teal" size="md">
                <Database className="w-5 h-5" />
              </IconBadge>
              <div>
                <div className="text-base font-semibold c-1">Kayıtlı Veritabanı Hazır</div>
                <div className="text-xs c-2 mt-0.5 tabular">
                  {archives.length} arşiv paketi · {totalClips.toLocaleString('tr-TR')} kayıt kullanıcı klasöründe güvende
                </div>
              </div>
            </div>
            <div className="flex items-center gap-2.5">
              <button
                onClick={() => setScreen('database')}
                className="px-4 py-2.5 rounded-xl text-sm font-medium app-subtle c-1 cursor-pointer"
              >
                Arşivi Yönet
              </button>
              <button
                onClick={() => setScreen('home')}
                className="px-5 py-2.5 rounded-xl text-sm font-medium text-white cursor-pointer"
                style={{ background: 'var(--green)' }}
              >
                Ana Özete Geç →
              </button>
            </div>
          </div>
        )}
      </div>
    );
  };

  /* ==================== SCREEN: ANA ÖZET (1 + 5 HİBRİT) ==================== */
  const renderHome = () => {
    const people = dashboard?.people ?? [];
    const programs = dashboard?.programs ?? [];
    const monthlyTotals = dashboard?.monthly_totals ?? Array(12).fill(0);
    const maxPersonTotal = Math.max(...people.map((p) => p.total), 1);
    const years = Array.from(new Set(['2026', ...(dashboard?.available_years ?? [])]));

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1260px] mx-auto px-6 py-6 space-y-7 pb-16">
          {/* Spotlight Search + Live Dynamic Channel / Group / Year Filters */}
          <section className="app-card rounded-3xl p-4 sm:p-5 space-y-3.5 relative">
            <div className="flex flex-wrap items-center gap-2.5">
              <div className="flex-1 min-w-[220px] flex items-center gap-3 px-4 py-2.5 rounded-2xl app-subtle">
                <Search className="w-4 h-4 c-3 shrink-0" />
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Kişi, sunucu, program, şehir veya konu ara..."
                  className="flex-1 bg-transparent text-sm c-1 outline-none"
                />
                {search && (
                  <button onClick={() => setSearch('')} className="text-xs c-3 hover:c-1 cursor-pointer">
                    Temizle
                  </button>
                )}
              </div>

              {/* Dynamic Channel Popover right on Home */}
              <div className="relative">
                <button
                  onClick={() => setChannelMenuOpen((o) => !o)}
                  data-tip="Ayarlara gitmeden aktif kanalları buradan anında değiştirebilirsiniz"
                  className="inline-flex items-center gap-1.5 px-3.5 py-2.5 rounded-2xl text-xs font-medium cursor-pointer"
                  style={{ background: 'var(--red-bg)', color: 'var(--red)' }}
                >
                  <Tv className="w-3.5 h-3.5" />
                  <span>Kanal: {channelLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {channelMenuOpen && (
                  <Glass
                    variant="regular"
                    className="absolute right-0 mt-2 w-64 rounded-2xl p-2 z-50 space-y-1 shadow-xl"
                  >
                    <div className="px-2.5 py-1 text-[11px] c-3 font-medium">Anlık Kanal Seçimi</div>
                    {channels.map((ch) => (
                      <button
                        key={ch.id}
                        onClick={async () => {
                          await api.toggleChannel(ch.id);
                          setChannels(await api.listChannels());
                        }}
                        className={`w-full px-2.5 py-2 rounded-xl flex items-center justify-between text-xs cursor-pointer ${
                          ch.active ? 'app-card font-medium c-1' : 'c-2 hover:c-1'
                        }`}
                      >
                        <span>{ch.name}</span>
                        <span
                          className="w-4 h-4 rounded flex items-center justify-center"
                          style={ch.active ? { background: 'var(--blue)', color: '#fff' } : { background: 'var(--subtle)' }}
                        >
                          {ch.active && <Check className="w-3 h-3" />}
                        </span>
                      </button>
                    ))}
                    <div className="pt-1 border-t b-hair">
                      <button
                        onClick={() => {
                          setChannelMenuOpen(false);
                          setSettingsTab('kanallar');
                          setScreen('settings');
                        }}
                        className="w-full px-2.5 py-1.5 rounded-xl text-xs text-left font-medium cursor-pointer"
                        style={{ color: 'var(--blue)' }}
                      >
                        + Yeni kanal ekle (Ayarlar)
                      </button>
                    </div>
                  </Glass>
                )}
              </div>

              {/* Dynamic Group Filter */}
              <select
                value={selectedGroupId ?? ''}
                onChange={(e) => setSelectedGroupId(e.target.value ? Number(e.target.value) : null)}
                data-tip="Oluşturduğunuz özel kişi gruplarına göre filtreler"
                className="px-3.5 py-2.5 rounded-2xl text-xs font-medium outline-none cursor-pointer"
                style={{ background: 'var(--indigo-bg)', color: 'var(--indigo)' }}
              >
                <option value="">Grup: Tüm Kişiler</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Grup: {g.name} ({g.members.length})
                  </option>
                ))}
              </select>

              {/* Dynamic Year Filter */}
              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                data-tip="Rapor yılını doğrudan buradan değiştirin"
                className="px-3.5 py-2.5 rounded-2xl text-xs font-medium app-subtle c-1 outline-none cursor-pointer"
              >
                <option value="Tümü">Yıl: Tümü</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    Yıl: {y}
                  </option>
                ))}
              </select>
            </div>

            {/* Category Quick Pills */}
            <div className="flex items-center gap-2 overflow-x-auto pb-0.5 scroll-clean">
              {(dashboard?.category_counts ?? []).map((cat) => {
                const meta = CATEGORY_META[cat.id];
                const on = category === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() => setCategory(cat.id)}
                    data-tip={meta?.sub}
                    className={`inline-flex items-center gap-2 px-3.5 py-2 rounded-xl text-xs font-medium whitespace-nowrap transition-all cursor-pointer ${
                      on ? 'text-white' : 'app-subtle c-1 hover:opacity-80'
                    }`}
                    style={on ? { background: `var(--${meta?.color || 'blue'})` } : undefined}
                  >
                    <span
                      className="w-2 h-2 rounded-full"
                      style={{ background: on ? '#fff' : `var(--${meta?.color || 'blue'})` }}
                    />
                    <span>{cat.label}</span>
                    <span className="opacity-75 tabular">{cat.count}</span>
                  </button>
                );
              })}
            </div>
          </section>

          {/* 4 Spacious Summary Cards */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {(dashboard?.category_counts ?? []).slice(0, 4).map((cat) => {
              const meta = CATEGORY_META[cat.id];
              const on = category === cat.id;
              return (
                <button
                  key={cat.id}
                  onClick={() => setCategory(cat.id)}
                  data-tip={meta?.sub}
                  className={`app-card rounded-3xl p-5 text-left transition-all cursor-pointer ${
                    on ? 'ring-2 ring-[var(--blue)]' : 'hover:-translate-y-0.5'
                  }`}
                >
                  <div className="flex items-center justify-between">
                    <IconBadge color={meta?.color || 'blue'}>{meta?.icon}</IconBadge>
                    {on && (
                      <span
                        className="text-[11px] font-medium px-2.5 py-1 rounded-full"
                        style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}
                      >
                        Aktif
                      </span>
                    )}
                  </div>
                  <div className="text-3xl font-semibold tabular c-1 mt-4">
                    {cat.count.toLocaleString('tr-TR')}
                  </div>
                  <div className="text-sm font-medium c-1 mt-1">{cat.label}</div>
                  <div className="text-xs c-3 mt-0.5 truncate">{meta?.sub}</div>
                </button>
              );
            })}
          </section>

          {category === 'sunucu' ? (
            /* Presenter & Program Analysis View */
            <section className="app-card rounded-3xl overflow-hidden">
              <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h2 className="text-base font-semibold m-0">Sunucu ve Program Analizi</h2>
                  <p className="text-xs c-3 mt-0.5 m-0">
                    XML kayıtlarındaki sunucu, program adı ve yayın sürelerinden otomatik çıkarılır
                  </p>
                </div>
                <button
                  onClick={() => handleExportExcel(null)}
                  className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                  style={{ background: 'var(--indigo)' }}
                >
                  Program Raporunu İndir
                </button>
              </div>
              <div className="overflow-x-auto scroll-clean">
                <table className="w-full text-xs text-left border-collapse">
                  <thead>
                    <tr className="border-b b-hair c-3" style={{ background: 'var(--subtle)' }}>
                      <th className="py-3 px-6 font-medium">Sunucu</th>
                      <th className="py-3 px-4 font-medium">Program Adı</th>
                      <th className="py-3 px-4 font-medium text-right">Yayın</th>
                      <th className="py-3 px-4 font-medium text-right">Canlı Bağlantı</th>
                      <th className="py-3 px-4 font-medium text-right">Konuk</th>
                      <th className="py-3 px-6 font-medium text-right">Ort. Süre</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y b-hair">
                    {programs.slice(0, 60).map((pr, idx) => (
                      <tr key={idx}>
                        <td className="py-3.5 px-6 font-semibold c-1 whitespace-nowrap">{pr.presenter}</td>
                        <td className="py-3.5 px-4 c-2">{pr.program_name}</td>
                        <td className="py-3.5 px-4 text-right tabular font-semibold c-1">{pr.broadcasts}</td>
                        <td className="py-3.5 px-4 text-right tabular" style={{ color: 'var(--red)' }}>
                          {pr.live_count}
                        </td>
                        <td className="py-3.5 px-4 text-right tabular" style={{ color: 'var(--amber)' }}>
                          {pr.guest_count}
                        </td>
                        <td className="py-3.5 px-6 text-right tabular c-3">{pr.avg_minutes} dk</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          ) : (
            <>
              {/* Interactive Multi-Chart + Ranked Top 5 */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-8 app-card rounded-3xl p-6 space-y-5">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold m-0">Grafik Görünümü</h2>
                      <p className="text-xs c-3 mt-0.5 m-0">
                        Seçili kanal, grup ve kategoriye göre anlık güncellenir
                      </p>
                    </div>
                    <SegmentedControl
                      size="sm"
                      value={chartType}
                      onValueChange={(v) => setChartType(v as ChartKind)}
                      items={[
                        { value: 'area', label: 'Alan' },
                        { value: 'bar', label: 'Sütun' },
                        { value: 'heatmap', label: 'Isı Haritası' },
                        { value: 'donut', label: 'Halka' },
                      ]}
                    />
                  </div>
                  <InteractiveChart
                    kind={chartType}
                    monthlyTotals={monthlyTotals}
                    people={people}
                    groups={groups}
                    onSelectPerson={handleOpenPerson}
                  />
                </div>

                <div className="lg:col-span-4 app-card rounded-3xl p-6 flex flex-col justify-between">
                  <div>
                    <h2 className="text-base font-semibold m-0">Öne Çıkanlar</h2>
                    <p className="text-xs c-3 mt-0.5 m-0">Detay için isme tıklayın</p>
                    <div className="mt-5 space-y-3.5">
                      {people.slice(0, 5).map((p) => (
                        <button
                          key={p.name}
                          onClick={() => handleOpenPerson(p.name)}
                          className="w-full text-left space-y-1.5 hover:opacity-80 cursor-pointer"
                        >
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-medium c-1 truncate">{p.name}</span>
                            <span className="font-semibold tabular c-1">{p.total}</span>
                          </div>
                          <div className="h-2 rounded-full overflow-hidden" style={{ background: 'var(--subtle)' }}>
                            <div
                              className="h-full rounded-full"
                              style={{
                                width: `${Math.round((p.total / maxPersonTotal) * 100)}%`,
                                background: 'var(--blue)',
                              }}
                            />
                          </div>
                        </button>
                      ))}
                      {people.length === 0 && (
                        <div className="text-xs c-3 py-6 text-center">Henüz kayıt bulunmuyor</div>
                      )}
                    </div>
                  </div>
                  <button
                    onClick={() => setScreen('groups')}
                    className="mt-6 w-full py-2.5 rounded-xl text-xs font-medium app-subtle c-1 hover:opacity-85 cursor-pointer"
                  >
                    Özel Kişi Grubu Oluştur / Düzenle →
                  </button>
                </div>
              </section>

              {/* Clickable Person List */}
              <section className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="text-base font-semibold m-0">Kişi Özeti</h2>
                  <span className="text-xs c-3 tabular">
                    {people.length} kişi · Aylık tablo ve yayın kayıtları için tıklayın
                  </span>
                </div>
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {people.slice(0, 80).map((p) => {
                    const pMax = Math.max(...p.counts, 1);
                    const peakMonth = MONTHS[p.counts.indexOf(pMax)] || '';
                    return (
                      <button
                        key={p.name}
                        onClick={() => handleOpenPerson(p.name)}
                        className="app-card rounded-3xl p-5 flex items-center justify-between gap-4 text-left transition-all hover:-translate-y-0.5 cursor-pointer"
                      >
                        <div className="flex items-center gap-3.5 min-w-0">
                          <IconBadge color={CATEGORY_META[category]?.color || 'red'}>
                            {CATEGORY_META[category]?.icon || <Radio className="w-5 h-5" />}
                          </IconBadge>
                          <div className="min-w-0">
                            <div className="text-sm font-semibold c-1 truncate">{p.name}</div>
                            <div className="text-xs c-2 mt-0.5 truncate">
                              {p.top_location ? `${p.top_location} · ` : ''}En yoğun: {peakMonth} ({pMax})
                            </div>
                            {p.groups.length > 0 && (
                              <div className="flex flex-wrap gap-1 mt-1.5">
                                {p.groups.map((gn) => (
                                  <span
                                    key={gn}
                                    className="text-[10px] px-2 py-0.5 rounded-md font-medium"
                                    style={{ background: 'var(--indigo-bg)', color: 'var(--indigo)' }}
                                  >
                                    {gn}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>
                        </div>
                        <div className="flex items-center gap-3 shrink-0">
                          <div className="text-right">
                            <div className="text-xl font-semibold tabular c-1">{p.total}</div>
                            <div className="text-[11px] c-3">kayıt</div>
                          </div>
                          <ChevronRight className="w-4 h-4 c-3" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              </section>
            </>
          )}
        </main>
      </>
    );
  };

  /* ==================== SCREEN: KİŞİ DETAYI ==================== */
  const renderDetail = () => {
    if (!personDetail) return null;
    const maxVal = Math.max(...personDetail.counts, 1);
    const peakMonth = MONTHS[personDetail.counts.indexOf(maxVal)] || '';

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1120px] mx-auto px-6 py-6 space-y-6 pb-16">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              onClick={() => setScreen('home')}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium app-card c-1 cursor-pointer"
            >
              <ChevronLeft className="w-4 h-4" />
              <span>Ana Özete Dön</span>
            </button>
            <button
              onClick={() => handleExportExcel(personDetail.name)}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
              style={{ background: 'var(--green)' }}
            >
              <FileSpreadsheet className="w-4 h-4" />
              <span>Kişi Excel İndir</span>
            </button>
          </div>

          <div className="app-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-6">
            <div className="flex items-center gap-4">
              <IconBadge color="red" size="lg">
                <Radio className="w-7 h-7" />
              </IconBadge>
              <div>
                <h1 className="text-2xl font-semibold m-0">{personDetail.name}</h1>
                <p className="text-sm c-2 mt-1 m-0">
                  {personDetail.role} {personDetail.top_location ? `· ${personDetail.top_location}` : ''} · {selectedYear}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-8">
              <div>
                <div className="text-xs c-3">Yıllık Toplam</div>
                <div className="text-3xl font-semibold tabular mt-0.5">{personDetail.total}</div>
              </div>
              <div>
                <div className="text-xs c-3">En Yoğun Ay</div>
                <div className="text-3xl font-semibold mt-0.5" style={{ color: 'var(--red)' }}>
                  {peakMonth}
                </div>
              </div>
            </div>
          </div>

          <div className="app-card rounded-3xl p-6 space-y-5">
            <h2 className="text-base font-semibold m-0">12 Aylık Dağılım</h2>
            <div className="grid grid-cols-12 gap-2.5 items-end h-44 pt-4">
              {personDetail.counts.map((v, i) => {
                const h = Math.max(5, Math.round((v / maxVal) * 100));
                const peak = v === maxVal && v > 0;
                return (
                  <div
                    key={i}
                    className="flex flex-col items-center gap-2 h-full justify-end"
                    data-tip={`${MONTHS[i]}: ${v} kayıt`}
                  >
                    <span className={`text-xs tabular ${peak ? 'font-semibold c-1' : 'c-3'}`}>{v}</span>
                    <div
                      className="w-full rounded-t-lg"
                      style={{
                        height: `${h}%`,
                        background: peak ? 'var(--red)' : 'var(--blue)',
                        opacity: v === 0 ? 0.14 : peak ? 1 : 0.72,
                      }}
                    />
                    <span className="text-xs c-2">{MONTHS_SHORT[i]}</span>
                  </div>
                );
              })}
            </div>
          </div>

          <div className="app-card rounded-3xl overflow-hidden">
            <div className="px-6 py-4 border-b b-hair flex items-center justify-between">
              <div>
                <h2 className="text-base font-semibold m-0">Doğrulanmış Yayın Kayıtları ({personDetail.clips.length})</h2>
                <p className="text-xs c-3 mt-0.5 m-0">Her satır doğrudan XML içindeki gerçek yayını gösterir</p>
              </div>
            </div>
            <div className="divide-y b-hair max-h-[480px] overflow-y-auto scroll-clean">
              {personDetail.clips.map((cl, idx) => (
                <div key={idx} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                  <div className="space-y-1 max-w-2xl">
                    <div className="text-sm font-medium c-1">
                      {cl.presenter ? `${cl.presenter} · ${cl.program_name}` : cl.clip_name}
                    </div>
                    <div className="text-xs c-2">{cl.snippet || cl.location || cl.role}</div>
                  </div>
                  <div className="text-right text-xs tabular shrink-0">
                    <div className="font-medium c-1">
                      {cl.date_str} {cl.start_time ? `· ${cl.start_time.slice(0, 5)}` : ''}
                    </div>
                    <div className="c-3">
                      {cl.channel} {cl.duration_min > 0 ? `· ${cl.duration_min} dk` : ''}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </>
    );
  };

  /* ==================== SCREEN: ÖZEL KİŞİ GRUPLARI ==================== */
  const renderGroups = () => {
    const activeGrp = groups.find((g) => g.id === selectedGroupManageId) || groups[0] || null;
    const gq = groupPeopleSearch.trim().toLocaleLowerCase('tr-TR');
    const filteredKnown = knownPeople.filter(([name]) => !gq || name.toLocaleLowerCase('tr-TR').includes(gq));

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1180px] mx-auto px-6 py-6 space-y-6 pb-16">
          <div>
            <h1 className="text-2xl font-semibold m-0">Özel Kişi Grupları</h1>
            <p className="text-sm c-2 mt-1 m-0">
              İstediğiniz isimde grup oluşturun (örneğin Simultane, İstanbul, Gece Ekibi) ve XML dosyalarından otomatik tanınan kişileri tek tıkla ekleyin.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-4 space-y-4">
              <div className="app-card rounded-3xl p-4 space-y-3">
                <div className="text-xs font-semibold c-2">Yeni Grup Oluştur</div>
                <div className="flex gap-2">
                  <input
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Örneğin: Simultane"
                    className="flex-1 px-3.5 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                  />
                  <button
                    onClick={async () => {
                      try {
                        const colors = ['indigo', 'teal', 'amber', 'blue', 'red', 'green'];
                        const created = await api.createGroup(newGroupName, colors[groups.length % colors.length]);
                        const next = await api.listGroups();
                        setGroups(next);
                        setSelectedGroupManageId(created.id);
                        setNewGroupName('');
                        notify(`${created.name} grubu oluşturuldu`);
                      } catch (e) {
                        notify(String(e));
                      }
                    }}
                    className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                    style={{ background: 'var(--blue)' }}
                  >
                    Ekle
                  </button>
                </div>
              </div>

              <div className="app-card rounded-3xl p-2 space-y-1">
                {groups.map((g) => (
                  <div
                    key={g.id}
                    className={`flex items-center justify-between px-3 py-2.5 rounded-2xl ${
                      activeGrp?.id === g.id ? 'app-subtle font-medium c-1' : 'c-2'
                    }`}
                  >
                    <button
                      onClick={() => setSelectedGroupManageId(g.id)}
                      className="flex items-center gap-3 flex-1 text-left cursor-pointer"
                    >
                      <IconBadge color={g.color || 'indigo'} size="sm">
                        <Tag className="w-3.5 h-3.5" />
                      </IconBadge>
                      <div>
                        <div className="text-sm c-1">{g.name}</div>
                        <div className="text-[11px] c-3">{g.members.length} kişi</div>
                      </div>
                    </button>
                    <button
                      onClick={async () => {
                        await api.deleteGroup(g.id);
                        const next = await api.listGroups();
                        setGroups(next);
                        if (selectedGroupId === g.id) setSelectedGroupId(null);
                        setSelectedGroupManageId(next[0]?.id ?? null);
                        notify('Grup silindi');
                      }}
                      data-tip="Grubu sil"
                      className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {groups.length === 0 && (
                  <div className="p-6 text-xs c-3 text-center">Henüz grup yok. Yukarıdan oluşturabilirsiniz.</div>
                )}
              </div>
            </div>

            <div className="md:col-span-8 app-card rounded-3xl overflow-hidden">
              {activeGrp ? (
                <>
                  <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold m-0">{activeGrp.name} Üyeleri</h2>
                      <p className="text-xs c-3 mt-0.5 m-0">
                        Bu gruba dahil olacak kişileri açın, ardından tek tıkla grup raporuna geçin
                      </p>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl app-subtle">
                        <Search className="w-3.5 h-3.5 c-3" />
                        <input
                          value={groupPeopleSearch}
                          onChange={(e) => setGroupPeopleSearch(e.target.value)}
                          placeholder="Kişi ara..."
                          className="bg-transparent text-xs c-1 outline-none w-32"
                        />
                      </div>
                      <button
                        onClick={() => {
                          setSelectedGroupId(activeGrp.id);
                          setScreen('home');
                        }}
                        className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                        style={{ background: 'var(--blue)' }}
                      >
                        Grup Raporunu Aç →
                      </button>
                    </div>
                  </div>
                  <div className="divide-y b-hair max-h-[500px] overflow-y-auto scroll-clean">
                    {filteredKnown.map(([name, role, cnt]) => {
                      const inside = activeGrp.members.includes(name);
                      return (
                        <div key={name} className="px-6 py-3 flex items-center justify-between gap-4">
                          <div>
                            <div className="text-sm font-medium c-1">{name}</div>
                            <div className="text-xs c-3">
                              {role} · {cnt} kayıt
                            </div>
                          </div>
                          <Switch
                            checked={inside}
                            onCheckedChange={async () => {
                              await api.toggleGroupMember(activeGrp.id, name);
                              setGroups(await api.listGroups());
                            }}
                          />
                        </div>
                      );
                    })}
                    {filteredKnown.length === 0 && (
                      <div className="p-8 text-xs c-3 text-center">
                        Önce XML dosyası yüklediğinizde tüm kişiler burada listelenir.
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-10 text-sm c-3 text-center">
                  Soldaki kutudan yeni bir grup oluşturarak başlayın.
                </div>
              )}
            </div>
          </div>
        </main>
      </>
    );
  };

  /* ==================== SCREEN: VERİTABANI ==================== */
  const renderDatabase = () => (
    <>
      {renderTopBar()}
      <main className="max-w-[1260px] mx-auto px-6 py-6 space-y-6 pb-16">
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold m-0">Yerel Veritabanı ve Arşivler</h1>
            <p className="text-sm c-2 mt-1 m-0">
              Yüklenen tüm XML dosyaları bilgisayarınızda güvenle biriktirilir. Aynı klip asla iki kez sayılmaz.
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              onClick={async () => {
                const p = await api.pickBackupSavePath();
                if (!p) return;
                await api.backupDatabase(p);
                notify('Veritabanı yedeği kaydedildi');
              }}
              className="px-4 py-2 rounded-xl text-sm font-medium app-card c-1 cursor-pointer"
            >
              Yedek Al
            </button>
            <button
              onClick={() => setScreen('wizard')}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
              style={{ background: 'var(--blue)' }}
            >
              <Upload className="w-4 h-4" />
              <span>Yeni XML Paketi Ekle</span>
            </button>
          </div>
        </div>

        {/* Archive Packs */}
        <section className="app-card rounded-3xl overflow-hidden">
          <div className="px-6 py-4 border-b b-hair">
            <h2 className="text-base font-semibold m-0">Yüklü XML Paketleri ({archives.length})</h2>
            <p className="text-xs c-3 mt-0.5 m-0">
              Raporlara dahil etmek istediğiniz paketleri açıp kapatabilir veya silebilirsiniz
            </p>
          </div>
          <div className="divide-y b-hair">
            {archives.map((arc) => (
              <div key={arc.id} className="px-6 py-4 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3.5">
                  <IconBadge color={arc.active ? 'blue' : 'teal'}>
                    <FolderOpen className="w-5 h-5" />
                  </IconBadge>
                  <div>
                    <div className="text-sm font-semibold c-1">{arc.name}</div>
                    <div className="text-xs c-3 tabular">
                      {arc.file_count} XML · {arc.clip_count.toLocaleString('tr-TR')} klip · {arc.imported_at}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-4">
                  <Switch
                    checked={arc.active}
                    onCheckedChange={async () => {
                      await api.toggleArchive(arc.id);
                      await loadMetadata();
                    }}
                  />
                  <button
                    onClick={async () => {
                      await api.deleteArchive(arc.id);
                      await loadMetadata();
                      notify(`${arc.name} arşivi silindi`);
                    }}
                    data-tip="Bu paketi ve kliplerini veritabanından sil"
                    className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
            {archives.length === 0 && (
              <div className="p-8 text-xs c-3 text-center">Henüz yüklenmiş XML paketi yok.</div>
            )}
          </div>
        </section>

        {/* Unified Searchable Clip Records */}
        <section className="app-card rounded-3xl overflow-hidden">
          <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
            <span className="text-base font-semibold">Tüm Kayıtlar ({dbRecords.length})</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl app-subtle">
                <Search className="w-4 h-4 c-3" />
                <input
                  value={dbSearch}
                  onChange={(e) => setDbSearch(e.target.value)}
                  placeholder="Sunucu, program, kişi, konum..."
                  className="bg-transparent text-xs c-1 outline-none w-48"
                />
              </div>
              <select
                value={dbChannelFilter}
                onChange={(e) => setDbChannelFilter(e.target.value)}
                className="px-3 py-2 rounded-xl text-xs app-subtle c-1 outline-none"
              >
                <option value="Tümü">Tüm Kanallar</option>
                {channels.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="overflow-x-auto max-h-[460px] scroll-clean">
            <table className="w-full text-xs text-left border-collapse">
              <thead>
                <tr className="border-b b-hair c-3" style={{ background: 'var(--subtle)' }}>
                  <th className="py-3 px-5 font-medium">Tarih / Süre</th>
                  <th className="py-3 px-4 font-medium">Kanal</th>
                  <th className="py-3 px-4 font-medium">Sunucu ve Program</th>
                  <th className="py-3 px-4 font-medium">Kişi ve Rol</th>
                  <th className="py-3 px-5 font-medium">Konum / Konu</th>
                </tr>
              </thead>
              <tbody className="divide-y b-hair">
                {dbRecords.map((cl, idx) => (
                  <tr key={idx}>
                    <td className="py-3 px-5 tabular whitespace-nowrap">
                      <span className="font-medium c-1">{cl.date_str}</span>{' '}
                      <span className="c-3">
                        {cl.start_time.slice(0, 5)} {cl.duration_min > 0 ? `· ${cl.duration_min} dk` : ''}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className="px-2.5 py-1 rounded-lg font-medium"
                        style={{ background: 'var(--red-bg)', color: 'var(--red)' }}
                      >
                        {cl.channel}
                      </span>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium c-1">{cl.presenter || '—'}</div>
                      <div className="c-3">{cl.program_name}</div>
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-medium c-1">{cl.person_name}</div>
                      <div className="c-3">{cl.role}</div>
                    </td>
                    <td className="py-3 px-5 c-2 max-w-xs truncate">{cl.snippet || cl.location}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </main>
    </>
  );

  /* ==================== SCREEN: ZENGİN AYARLAR ==================== */
  const renderSettings = () => {
    const cq = camSearch.trim().toLowerCase();
    const filteredCams = cameras.filter(
      (c) => !cq || c.code.toLowerCase().includes(cq) || c.label.toLowerCase().includes(cq)
    );

    const tabs: { id: SettingsTab; label: string; color: string; icon: React.ReactNode }[] = [
      { id: 'kanallar', label: 'Yayın Kanalları', color: 'red', icon: <Tv className="w-4 h-4" /> },
      { id: 'kameralar', label: 'Kamera Kodları (Otomatik)', color: 'teal', icon: <Camera className="w-4 h-4" /> },
      { id: 'excel', label: 'Excel ve Raporlama', color: 'green', icon: <FileSpreadsheet className="w-4 h-4" /> },
      { id: 'yedek', label: 'Kurulum ve Yedekleme', color: 'indigo', icon: <ShieldCheck className="w-4 h-4" /> },
    ];

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1160px] mx-auto px-6 py-6 pb-16">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <nav className="md:col-span-4 app-card rounded-3xl p-2.5 space-y-1">
              {tabs.map((t) => (
                <button
                  key={t.id}
                  onClick={() => setSettingsTab(t.id)}
                  className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-2xl text-left transition-colors cursor-pointer ${
                    settingsTab === t.id ? 'app-subtle font-medium c-1' : 'c-2 hover:c-1'
                  }`}
                >
                  <IconBadge color={t.color} size="sm">
                    {t.icon}
                  </IconBadge>
                  <span className="text-sm">{t.label}</span>
                </button>
              ))}
            </nav>

            <div className="md:col-span-8 space-y-5">
              {settingsTab === 'kanallar' && (
                <>
                  <div>
                    <h2 className="text-xl font-semibold m-0">Yayın Kanalları</h2>
                    <p className="text-sm c-2 mt-1 m-0">
                      Ana ekrandaki kanal filtresinde görünecek kanalları yönetin. Yeni kanal eklediğinizde veritabanında anında tanınır.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl divide-y b-hair overflow-hidden">
                    {channels.map((ch) => (
                      <div key={ch.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
                        <div className="flex items-center gap-3">
                          <IconBadge color={ch.color || 'blue'} size="sm">
                            <Tv className="w-4 h-4" />
                          </IconBadge>
                          <div>
                            <div className="text-sm font-medium c-1">{ch.name}</div>
                            <div className="text-xs c-3">
                              {ch.desc_text || `Arama kalıbı: ${ch.pattern}`}
                            </div>
                          </div>
                        </div>
                        <div className="flex items-center gap-3">
                          <Switch
                            checked={ch.active}
                            onCheckedChange={async () => {
                              await api.toggleChannel(ch.id);
                              setChannels(await api.listChannels());
                            }}
                          />
                          <button
                            onClick={async () => {
                              await api.deleteChannel(ch.id);
                              setChannels(await api.listChannels());
                              notify(`${ch.name} silindi`);
                            }}
                            data-tip="Kanalı sil"
                            className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                  <div className="app-card rounded-3xl p-4 flex flex-wrap gap-2.5">
                    <input
                      value={newChannelName}
                      onChange={(e) => setNewChannelName(e.target.value)}
                      placeholder="Kanal adı (ör. A Haber Radyo)"
                      className="flex-1 min-w-[160px] px-4 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                    />
                    <input
                      value={newChannelPattern}
                      onChange={(e) => setNewChannelPattern(e.target.value)}
                      placeholder="XML eşleşme kelimesi (isteğe bağlı)"
                      className="flex-1 min-w-[160px] px-4 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                    />
                    <button
                      onClick={async () => {
                        try {
                          await api.addChannel(newChannelName, newChannelPattern, 'Kullanıcı tanımlı kanal');
                          setChannels(await api.listChannels());
                          setNewChannelName('');
                          setNewChannelPattern('');
                          notify('Yeni kanal eklendi');
                        } catch (e) {
                          notify(String(e));
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
                      style={{ background: 'var(--blue)' }}
                    >
                      <Plus className="w-4 h-4" />
                      <span>Ekle</span>
                    </button>
                  </div>
                </>
              )}

              {settingsTab === 'kameralar' && (
                <>
                  <div>
                    <h2 className="text-xl font-semibold m-0">3G / 4G / 5G Kamera Kodları</h2>
                    <p className="text-sm c-2 mt-1 m-0">
                      Program XML dosyalarındaki tüm 3G, 4G ve 5G kamera numaralarını otomatik algılayıp bu tabloya listeler. Tekrar ekleme engellidir ve her satır silinebilir.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl px-5 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium c-1">
                        Ham 3G / 4G / 5G saha kayıtlarını yayın raporundan hariç tut
                      </div>
                      <div className="text-xs c-3">
                        Açıkken sadece ana yayın kayıtları sayılır, isterseniz aşağıdaki tablodan tekil kamera açabilirsiniz
                      </div>
                    </div>
                    <Switch
                      checked={settings?.hide_field_feeds ?? true}
                      onCheckedChange={async (checked) => {
                        await api.updateSetting('hide_field_feeds', checked ? 'true' : 'false');
                        setSettings(await api.getSettings());
                      }}
                    />
                  </div>

                  <div className="app-card rounded-3xl overflow-hidden">
                    <div className="px-5 py-3.5 border-b b-hair flex flex-wrap items-center justify-between gap-3">
                      <span className="text-sm font-semibold">
                        Algılanan ve Kayıtlı Kameralar ({cameras.length})
                      </span>
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl app-subtle">
                        <Search className="w-3.5 h-3.5 c-3" />
                        <input
                          value={camSearch}
                          onChange={(e) => setCamSearch(e.target.value)}
                          placeholder="Kod veya bölge ara..."
                          className="bg-transparent text-xs c-1 outline-none w-36"
                        />
                      </div>
                    </div>
                    <div className="max-h-72 overflow-y-auto scroll-clean">
                      <table className="w-full text-xs text-left border-collapse">
                        <thead>
                          <tr className="border-b b-hair c-3" style={{ background: 'var(--subtle)' }}>
                            <th className="py-2.5 px-5 font-medium">Kod</th>
                            <th className="py-2.5 px-4 font-medium">Bölge / Etiket</th>
                            <th className="py-2.5 px-4 font-medium text-right">Kayıt</th>
                            <th className="py-2.5 px-4 font-medium text-center">Durum</th>
                            <th className="py-2.5 px-4 font-medium text-right">Sil</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y b-hair">
                          {filteredCams.map((cam) => (
                            <tr key={cam.code}>
                              <td className="py-2.5 px-5 font-semibold tabular c-1">{cam.code}</td>
                              <td className="py-2.5 px-4 c-2">{cam.label || 'Otomatik algılandı'}</td>
                              <td className="py-2.5 px-4 text-right tabular c-3">{cam.clip_count}</td>
                              <td className="py-2.5 px-4 text-center">
                                <button
                                  onClick={async () => {
                                    await api.updateCamera(cam.code, cam.label, !cam.excluded);
                                    setCameras(await api.listCameras());
                                  }}
                                  className="px-2.5 py-1 rounded-lg font-medium cursor-pointer"
                                  style={
                                    cam.excluded
                                      ? { background: 'var(--subtle)', color: 'var(--ink-2)' }
                                      : { background: 'var(--green-bg)', color: 'var(--green)' }
                                  }
                                >
                                  {cam.excluded ? 'Hariç' : 'Dahil'}
                                </button>
                              </td>
                              <td className="py-2.5 px-4 text-right">
                                <button
                                  onClick={async () => {
                                    await api.deleteCamera(cam.code);
                                    setCameras(await api.listCameras());
                                    notify(`${cam.code} silindi`);
                                  }}
                                  className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                    <div className="px-5 py-3.5 border-t b-hair flex flex-wrap gap-2" style={{ background: 'var(--subtle)' }}>
                      <input
                        value={newCamCode}
                        onChange={(e) => setNewCamCode(e.target.value)}
                        placeholder="Kod (ör. 5G-18)"
                        className="w-32 px-3 py-1.5 rounded-xl text-xs app-card c-1 outline-none"
                      />
                      <input
                        value={newCamLabel}
                        onChange={(e) => setNewCamLabel(e.target.value)}
                        placeholder="İsteğe bağlı bölge veya ünite adı"
                        className="flex-1 min-w-[160px] px-3 py-1.5 rounded-xl text-xs app-card c-1 outline-none"
                      />
                      <button
                        onClick={async () => {
                          try {
                            await api.addCamera(newCamCode, newCamLabel);
                            setCameras(await api.listCameras());
                            setNewCamCode('');
                            setNewCamLabel('');
                            notify('Kamera kodu eklendi');
                          } catch (e) {
                            notify(String(e));
                          }
                        }}
                        className="px-4 py-1.5 rounded-xl text-xs font-medium text-white cursor-pointer"
                        style={{ background: 'var(--blue)' }}
                      >
                        Ekle
                      </button>
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'excel' && (
                <>
                  <h2 className="text-xl font-semibold m-0">Excel ve Raporlama</h2>
                  <div className="app-card rounded-3xl divide-y b-hair">
                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Detay Sayfasını Excel’e Ekle</div>
                        <div className="text-xs c-3">
                          İkinci sayfada tarih, saat, sunucu, program ve süre bilgilerini listeler
                        </div>
                      </div>
                      <Switch
                        checked={settings?.include_detail_sheet ?? true}
                        onCheckedChange={async (checked) => {
                          await api.updateSetting('include_detail_sheet', checked ? 'true' : 'false');
                          setSettings(await api.getSettings());
                        }}
                      />
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'yedek' && (
                <>
                  <h2 className="text-xl font-semibold m-0">Kurulum, Portable Mod ve Yedekleme</h2>
                  <div className="app-card rounded-3xl divide-y b-hair">
                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Güncellemelerde Veri Koruması</div>
                        <div className="text-xs c-3">
                          Veritabanı, özel gruplar ve kanallar kullanıcı klasöründe güvenle saklanır
                        </div>
                      </div>
                      <span
                        className="px-3 py-1 rounded-full text-xs font-medium"
                        style={{ background: 'var(--green-bg)', color: 'var(--green)' }}
                      >
                        Aktif
                      </span>
                    </div>
                    <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Tam Yedek Al veya Geri Yükle</div>
                        <div className="text-xs c-3">
                          Tüm arşivi, grupları ve kanalları başka bilgisayara tek dosya ile taşıyın
                        </div>
                      </div>
                      <div className="flex gap-2">
                        <button
                          onClick={async () => {
                            const p = await api.pickBackupSavePath();
                            if (!p) return;
                            await api.backupDatabase(p);
                            notify('Tam yedek alındı');
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-medium app-subtle c-1 cursor-pointer"
                        >
                          Yedek Al
                        </button>
                        <button
                          onClick={async () => {
                            const p = await api.pickBackupOpenPath();
                            if (!p) return;
                            await api.restoreDatabase(p);
                            await loadMetadata();
                            notify('Yedek başarıyla geri yüklendi');
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-medium app-subtle c-1 cursor-pointer"
                        >
                          Yedek Yükle
                        </button>
                      </div>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>
        </main>
      </>
    );
  };

  return (
    <div className={`app-canvas transition-colors ${dark ? 'mode-dark' : 'mode-light'}`}>
      {screen === 'wizard' && renderWizard()}
      {screen === 'home' && renderHome()}
      {screen === 'detail' && renderDetail()}
      {screen === 'groups' && renderGroups()}
      {screen === 'database' && renderDatabase()}
      {screen === 'settings' && renderSettings()}

      {toastMsg && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl text-xs font-medium text-white shadow-xl"
          style={{ background: '#1d1d1f' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

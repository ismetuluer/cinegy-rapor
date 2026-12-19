import React, { useEffect, useLayoutEffect, useState, useCallback, useRef } from 'react';
import { getCurrentWebview } from '@tauri-apps/api/webview';
import { listen } from '@tauri-apps/api/event';
import { Switch, Spinner } from 'glisse';
import {
  Radio,
  Users,
  Phone,
  Mic,
  Camera,
  Tv,
  FolderOpen,
  Upload,
  FileBarChart,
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
  Sparkles,
  SlidersHorizontal,
  ImagePlus,
  ArrowLeft,
  ArrowRight,
  X,
  Keyboard,
  Printer,
  RefreshCw,
  ExternalLink,
  Pencil,
  UserPlus,
  UserMinus,
} from 'lucide-react';
import { api } from './api';
import { InteractiveChart, MONTHS, MONTHS_SHORT, type ChartKind } from './components/Charts';
import { ReportModal, type ReportFormat } from './components/ReportModal';
import { ALL_SEARCH_DROPLETS, LiquidSearch } from './components/LiquidSearch';
import { UpdateButton } from './components/UpdateButton';
import type {
  AppSettings,
  ArchivePack,
  CameraEntry,
  ChannelConfig,
  ClipRecord,
  DashboardQuery,
  DashboardResponse,
  DashboardWidget,
  GroupSuggestion,
  PersonDetailResponse,
  PersonGroup,
  ReportColumnsConfig,
  StartupUpdateStatus,
  UpdateInfo,
  UpdateProgress,
} from './types';

type Screen = 'wizard' | 'home' | 'detail' | 'groups' | 'database' | 'settings' | 'pdf_preview';
type SettingsTab = 'kanallar' | 'kameralar' | 'rapor' | 'medya' | 'yedek';

const ALL_CATEGORY_IDS = ['canli', 'sunucu', 'konuk', 'roportaj', 'telefon', 'mk'] as const;

const CATEGORY_META: Record<
  string,
  { title: string; slug: string; sub: string; color: string; icon: React.ReactNode }
> = {
  canli: {
    title: 'Canlı Bağlantılar',
    slug: 'Canli_Baglantilar',
    sub: 'Yayın içi canlı muhabir bağlantıları',
    color: 'red',
    icon: <Radio className="w-5 h-5" strokeWidth={1.75} />,
  },
  sunucu: {
    title: 'Sunucu & Programlar',
    slug: 'Sunucu_ve_Programlar',
    sub: 'Sunucu adı ve program yayın sayıları',
    color: 'indigo',
    icon: <Tv className="w-5 h-5" strokeWidth={1.75} />,
  },
  konuk: {
    title: 'Stüdyo Konukları',
    slug: 'Studyo_Konuklari',
    sub: 'Stüdyo ve canlı bağlantı konukları',
    color: 'amber',
    icon: <Users className="w-5 h-5" strokeWidth={1.75} />,
  },
  roportaj: {
    title: 'Yakın Plan Röportaj',
    slug: 'Yakin_Plan_Roportaj',
    sub: 'Saha ve özel röportaj kayıtları',
    color: 'blue',
    icon: <Mic className="w-5 h-5" strokeWidth={1.75} />,
  },
  telefon: {
    title: 'Telefon Bağlantısı',
    slug: 'Telefon_Baglantisi',
    sub: 'Son dakika canlı telefon yayınları',
    color: 'green',
    icon: <Phone className="w-5 h-5" strokeWidth={1.75} />,
  },
  mk: {
    title: 'Muhabir & Kameraman',
    slug: 'Muhabir_ve_Kameraman',
    sub: 'M-Muhabir ve K-Kameraman kişi dökümü',
    color: 'teal',
    icon: <Camera className="w-5 h-5" strokeWidth={1.75} />,
  },
};

function sanitizeSlug(s: string): string {
  return s
    .replace(/[İI]/g, 'I')
    .replace(/ı/g, 'i')
    .replace(/[Ğğ]/g, 'g')
    .replace(/[Üü]/g, 'u')
    .replace(/[Şş]/g, 's')
    .replace(/[Öö]/g, 'o')
    .replace(/[Çç]/g, 'c')
    .replace(/[^a-zA-Z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');
}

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

function PersonAvatar({
  photoData,
  color,
  size = 'md',
  fallback,
}: {
  photoData?: string;
  color: string;
  size?: 'md' | 'lg';
  fallback: React.ReactNode;
}) {
  if (photoData) {
    const dim = size === 'lg' ? 'w-14 h-14 rounded-2xl' : 'w-11 h-11 rounded-xl';
    return <img src={photoData} alt="" className={`${dim} object-cover shrink-0 border b-hair`} />;
  }
  return (
    <IconBadge color={color} size={size}>
      {fallback}
    </IconBadge>
  );
}

export default function App() {
  const [screen, setScreen] = useState<Screen>('wizard');
  const [settingsTab, setSettingsTab] = useState<SettingsTab>('kanallar');
  const [dark, setDark] = useState(false);
  const [busy, setBusy] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [toastMsg, setToastMsg] = useState('');
  const [editHomeMode, setEditHomeMode] = useState(false);

  // Report Studio Modal state
  const [reportModalOpen, setReportModalOpen] = useState(false);
  const [reportPersonFilter, setReportPersonFilter] = useState<string | null>(null);
  const [pdfTitle, setPdfTitle] = useState('');

  // Auto-Updater state (nxtr pattern)
  const [updateInfo, setUpdateInfo] = useState<UpdateInfo | null>(null);
  const [updateProgress, setUpdateProgress] = useState<UpdateProgress | null>(null);
  const [updating, setUpdating] = useState(false);
  const [checkingUpdate, setCheckingUpdate] = useState(false);
  const [startupNotice, setStartupNotice] = useState<StartupUpdateStatus | null>(null);

  // Interruptible Quick-Preview Slide-Over Drawer state
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [drawerDetail, setDrawerDetail] = useState<PersonDetailResponse | null>(null);

  // Sliding Liquid Lens navigation refs
  const navTrackRef = useRef<HTMLElement>(null);
  const [lensStyle, setLensStyle] = useState<{ left: number; width: number; ready: boolean }>({
    left: 0,
    width: 0,
    ready: false,
  });

  // Persisted data
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [channels, setChannels] = useState<ChannelConfig[]>([]);
  const [cameras, setCameras] = useState<CameraEntry[]>([]);
  const [groups, setGroups] = useState<PersonGroup[]>([]);
  const [suggestions, setSuggestions] = useState<GroupSuggestion[]>([]);
  const [archives, setArchives] = useState<ArchivePack[]>([]);
  const [knownPeople, setKnownPeople] = useState<[string, string, number][]>([]);

  // Live Home Filters
  const [category, setCategory] = useState('canli');
  const [programViewMode, setProgramViewMode] = useState<'sunucu' | 'program' | 'birlesik'>('sunucu');
  const [selectedYear, setSelectedYear] = useState('2026');
  const [selectedGroupId, setSelectedGroupId] = useState<number | null>(null);
  const [search, setSearch] = useState('');
  const [channelMenuOpen, setChannelMenuOpen] = useState(false);
  const searchInputRef = useRef<HTMLInputElement>(null);

  // Query results
  const [dashboard, setDashboard] = useState<DashboardResponse | null>(null);
  const [personDetail, setPersonDetail] = useState<PersonDetailResponse | null>(null);
  const [dbRecords, setDbRecords] = useState<ClipRecord[]>([]);

  // Inline editing & form states
  const [editingPerson, setEditingPerson] = useState(false);
  const [editPersonName, setEditPersonName] = useState('');
  const [editPersonLocation, setEditPersonLocation] = useState('');
  const [selectedGroupManageId, setSelectedGroupManageId] = useState<number | null>(null);
  const [newGroupName, setNewGroupName] = useState('');
  const [groupPeopleSearch, setGroupPeopleSearch] = useState('');
  const [addingGroupMember, setAddingGroupMember] = useState(false);
  const [addMemberSearch, setAddMemberSearch] = useState('');
  const [newChannelName, setNewChannelName] = useState('');
  const [newChannelPattern, setNewChannelPattern] = useState('');
  const [editingChannelId, setEditingChannelId] = useState<number | null>(null);
  const [editChName, setEditChName] = useState('');
  const [editChPattern, setEditChPattern] = useState('');
  const [editChDesc, setEditChDesc] = useState('');
  const [camSearch, setCamSearch] = useState('');
  const [newCamCode, setNewCamCode] = useState('');
  const [newCamLabel, setNewCamLabel] = useState('');
  const [editingCamCode, setEditingCamCode] = useState<string | null>(null);
  const [editCamLabel, setEditCamLabel] = useState('');
  const [dbSearch, setDbSearch] = useState('');
  const [dbChannelFilter, setDbChannelFilter] = useState('Tümü');

  const notify = useCallback((msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg((cur) => (cur === msg ? '' : cur)), 3000);
  }, []);

  // Sync theme to document root for Glisse components
  useEffect(() => {
    document.documentElement.dataset.theme = dark ? 'dark' : 'light';
    document.documentElement.style.colorScheme = dark ? 'dark' : 'light';
  }, [dark]);

  // Global pointer tracker for subtle Liquid Glass specular rim sheen
  useEffect(() => {
    const onMove = (e: PointerEvent) => {
      const el = (e.target as HTMLElement | null)?.closest('.lg-specular') as HTMLElement | null;
      if (!el) return;
      const r = el.getBoundingClientRect();
      el.style.setProperty('--mx', `${e.clientX - r.left}px`);
      el.style.setProperty('--my', `${e.clientY - r.top}px`);
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    return () => window.removeEventListener('pointermove', onMove);
  }, []);

  // Measure sliding Liquid Glass lens thumb position across top nav items
  const syncNavLens = useCallback(() => {
    const track = navTrackRef.current;
    if (!track) return;
    const activeBtn = track.querySelector('[data-nav-active="true"]') as HTMLElement | null;
    if (!activeBtn) {
      setLensStyle((prev) => ({ ...prev, ready: false }));
      return;
    }
    setLensStyle({ left: activeBtn.offsetLeft, width: activeBtn.offsetWidth, ready: true });
  }, []);

  useLayoutEffect(() => {
    syncNavLens();
    window.addEventListener('resize', syncNavLens);
    return () => window.removeEventListener('resize', syncNavLens);
  }, [screen, syncNavLens]);

  // Startup update status ("v2.1.0 kuruldu") + silent background check + progress listener
  useEffect(() => {
    let unlisten: (() => void) | undefined;
    listen<UpdateProgress>('update-progress', (ev) => {
      setUpdateProgress(ev.payload);
    })
      .then((fn) => {
        unlisten = fn;
      })
      .catch(() => {});

    api
      .takeUpdateStatus()
      .then((st) => {
        if (st.just_installed_version || st.failed_reason) {
          setStartupNotice(st);
        }
      })
      .catch(() => {});

    return () => {
      if (unlisten) unlisten();
    };
  }, []);

  useEffect(() => {
    if (!settings?.auto_check_updates) return;
    const t = setTimeout(() => {
      api
        .checkUpdate()
        .then((info) => {
          if (info.has_update) setUpdateInfo(info);
        })
        .catch(() => {});
    }, 1800);
    return () => clearTimeout(t);
  }, [settings?.auto_check_updates]);

  // Native Desktop Keyboard Shortcuts & Suppress Browser Ctrl+A / Context Menu
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'a' && !inField) {
        e.preventDefault();
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setScreen('home');
        setTimeout(() => searchInputRef.current?.focus(), 40);
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'i') {
        e.preventDefault();
        setScreen('wizard');
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'r') {
        e.preventDefault();
        setReportPersonFilter(null);
        setReportModalOpen(true);
      } else if ((e.ctrlKey || e.metaKey) && e.key === ',') {
        e.preventDefault();
        setScreen('settings');
      } else if (e.key === 'Escape') {
        setChannelMenuOpen(false);
        setReportModalOpen(false);
        if (drawerOpen) {
          setDrawerOpen(false);
          return;
        }
        if (screen === 'detail' || screen === 'pdf_preview') setScreen('home');
      }
    };
    const onContext = (e: MouseEvent) => {
      const target = e.target as HTMLElement | null;
      const inField =
        target?.tagName === 'INPUT' || target?.tagName === 'TEXTAREA' || target?.tagName === 'TD';
      if (!inField) e.preventDefault();
    };
    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('contextmenu', onContext);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('contextmenu', onContext);
    };
  }, [screen]);

  const buildQuery = useCallback((): DashboardQuery => {
    const activeChannels = channels.filter((c) => c.active).map((c) => c.name);
    return {
      category,
      channels: activeChannels,
      year: selectedYear,
      group_id: selectedGroupId,
      search,
      hide_field_feeds: settings?.hide_field_feeds ?? true,
      merge_consecutive_sessions: settings?.merge_consecutive_sessions ?? true,
    };
  }, [category, channels, selectedYear, selectedGroupId, search, settings]);

  const loadMetadata = useCallback(async () => {
    const [st, ch, cam, grp, sug, arc, people] = await Promise.all([
      api.getSettings(),
      api.listChannels(),
      api.listCameras(),
      api.listGroups(),
      api.suggestGroups(),
      api.listArchives(),
      api.listKnownPeople(),
    ]);
    setSettings(st);
    setDark(st.theme === 'dark');
    setSelectedYear(st.default_year || '2026');
    setChannels(ch);
    setCameras(cam);
    setGroups(grp);
    setSuggestions(sug);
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
          `${res.files_processed} XML aktarıldı: ${res.clips_added} yeni klip, ${res.clips_skipped_duplicate} tekrar atlandı`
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
          if (paths.length > 0) handleImportPaths(paths);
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
    setDrawerOpen(false);
    setEditingPerson(false);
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

  const handleQuickPreviewPerson = async (name: string) => {
    setDrawerOpen(true);
    try {
      const detail = await api.queryPersonDetail(name, buildQuery());
      setDrawerDetail(detail);
    } catch (e) {
      notify(String(e));
    }
  };

  const handleStartUpdate = async () => {
    if (!updateInfo || updating) return;
    if (!updateInfo.can_self_update) {
      await api.openExternalUrl(updateInfo.release_url).catch(() => {});
      notify('Tarayıcıda yeni sürüm sayfası açıldı');
      return;
    }
    setUpdating(true);
    setUpdateProgress({ stage: 'downloading', percent: 0, downloaded_mb: 0, total_mb: 0 });
    try {
      await api.downloadAndInstallUpdate(updateInfo);
    } catch (e) {
      setUpdating(false);
      setUpdateProgress(null);
      notify(`Güncelleme hatası: ${String(e)}`);
    }
  };

  const handleManualCheckUpdate = async () => {
    setCheckingUpdate(true);
    try {
      const info = await api.checkUpdate();
      setUpdateInfo(info);
      if (info.has_update) {
        notify(`Yeni sürüm bulundu: v${info.latest_version}`);
      } else {
        notify(`Uygulama güncel (v${info.current_version})`);
      }
    } catch (e) {
      notify(`Denetim başarısız: ${String(e)}`);
    } finally {
      setCheckingUpdate(false);
    }
  };

  const saveSearchDroplets = async (nextDroplets: string[]) => {
    if (!settings) return;
    setSettings({ ...settings, search_droplets: nextDroplets });
    await api.updateSetting('search_droplets', JSON.stringify(nextDroplets));
  };

  // Dynamic context-aware report filename & title builder
  const buildReportMeta = (personFilter: string | null) => {
    const activeChs = channels.filter((c) => c.active);
    const chPart = activeChs.length === 1 ? activeChs[0].name : activeChs.length > 1 ? 'Coklu_Kanal' : 'Tum_Kanallar';
    const catMeta = CATEGORY_META[category] ?? { title: 'Yayın Raporu', slug: 'Yayin_Raporu' };
    const grp = groups.find((g) => g.id === selectedGroupId);

    const slugParts = [sanitizeSlug(chPart)];
    const titleParts = [activeChs.length === 1 ? activeChs[0].name : 'Yayın'];

    if (personFilter) {
      slugParts.push(sanitizeSlug(personFilter));
      titleParts.push(personFilter);
    } else if (grp) {
      slugParts.push(sanitizeSlug(grp.name));
      titleParts.push(grp.name);
    }
    slugParts.push(catMeta.slug);
    titleParts.push(catMeta.title);
    slugParts.push(sanitizeSlug(selectedYear));
    titleParts.push(selectedYear);

    return {
      filenameBase: slugParts.filter(Boolean).join('_'),
      title: titleParts.join(' - '),
    };
  };

  const handleRunExport = async (
    format: ReportFormat,
    filenameBase: string,
    title: string,
    includeDetail: boolean
  ) => {
    setReportModalOpen(false);
    if (format === 'pdf') {
      setPdfTitle(title);
      setScreen('pdf_preview');
      return;
    }
    const ext = format === 'docx' ? 'docx' : 'xlsx';
    const savePath = await api.pickSavePath(`${filenameBase}.${ext}`, format);
    if (!savePath) return;
    setBusy(true);
    try {
      await api.exportReport({
        output_path: savePath,
        format,
        report_title: title,
        query: buildQuery(),
        person_filter: reportPersonFilter,
        include_detail: includeDetail,
        include_programs: category === 'sunucu',
        columns: settings?.report_columns ?? {
          summary_location: true,
          summary_groups: true,
          detail_date: true,
          detail_channel: true,
          detail_presenter: true,
          detail_program: true,
          detail_person: true,
          detail_role: true,
          detail_location: true,
          detail_snippet: true,
          detail_clip_time: false,
          detail_clip_duration: false,
        },
      });
      notify(`${format === 'docx' ? 'Word' : 'Excel'} raporu kaydedildi`);
    } catch (e) {
      notify(`Rapor hatası: ${String(e)}`);
    } finally {
      setBusy(false);
    }
  };

  const saveSummaryCards = async (cards: string[]) => {
    if (!settings) return;
    const next = { ...settings, visible_summary_cards: cards };
    setSettings(next);
    await api.updateSetting('visible_summary_cards', JSON.stringify(cards));
  };

  const saveWidgets = async (widgets: DashboardWidget[]) => {
    if (!settings) return;
    const next = { ...settings, dashboard_widgets: widgets };
    setSettings(next);
    await api.updateSetting('dashboard_widgets', JSON.stringify(widgets));
  };

  const saveReportColumns = async (cols: ReportColumnsConfig) => {
    if (!settings) return;
    const next = { ...settings, report_columns: cols };
    setSettings(next);
    await api.updateSetting('report_columns', JSON.stringify(cols));
  };

  const handleToggleTheme = async () => {
    const next = !dark;
    setDark(next);
    await api.updateSetting('theme', next ? 'dark' : 'light');
  };

  const activeChannels = channels.filter((c) => c.active);
  const singleActiveChannel = activeChannels.length === 1 ? activeChannels[0] : null;
  const channelLabel =
    activeChannels.length === 0
      ? 'Tüm Kanallar'
      : activeChannels.length === 1
        ? activeChannels[0].name
        : `${activeChannels[0].name} +${activeChannels.length - 1}`;

  const visibleCards = settings?.visible_summary_cards ?? ['canli', 'sunucu', 'konuk', 'roportaj'];
  const widgets = settings?.dashboard_widgets ?? [
    { id: 'w_main_chart', kind: 'area', title: 'Aylık Yayın Akışı', span: 'wide' },
    { id: 'w_top5', kind: 'top5', title: 'Öne Çıkanlar', span: 'narrow' },
  ];

  /* ==================== FLOATING TOP BAR (FIXED LIGHT/DARK GLASS + DOWNWARD TOOLTIPS) ==================== */
  const renderTopBar = () => (
    <header className="max-w-[1260px] mx-auto px-6 pt-5 pb-2 flex flex-wrap items-center justify-between gap-4 no-print">
      <button onClick={() => setScreen('home')} className="flex items-center gap-3 text-left cursor-pointer">
        {singleActiveChannel?.logo_data ? (
          <img
            src={singleActiveChannel.logo_data}
            alt={singleActiveChannel.name}
            className="w-10 h-10 rounded-xl object-contain app-card p-1 shrink-0"
          />
        ) : (
          <IconBadge color="red">
            <Radio className="w-5 h-5" strokeWidth={1.75} />
          </IconBadge>
        )}
        <div>
          <div className="text-base font-semibold c-1 leading-tight">Cinegy Raporlayıcı</div>
          <div className="text-xs c-3 tabular">
            {(dashboard?.total_clips_in_db ?? 0).toLocaleString('tr-TR')} kayıt · {groups.length} grup
          </div>
        </div>
      </button>

      {/* Theme-Synced Sliding Liquid Glass Lens Nav Bar */}
      <nav ref={navTrackRef} className="lens-track glass-chrome">
        {lensStyle.ready && (
          <div
            className="lens-thumb"
            style={{
              width: `${lensStyle.width}px`,
              transform: `translateX(${lensStyle.left}px)`,
            }}
          />
        )}
        {(
          [
            { id: 'home', label: 'Özet', icon: <Home className="w-3.5 h-3.5" />, color: 'blue', tip: 'Özet kartları, canlı filtreler ve grafikler' },
            { id: 'groups', label: 'Kişi Grupları', icon: <Tag className="w-3.5 h-3.5" />, color: 'indigo', tip: 'Akıllı önerilerle veya elle kişi grupları oluşturun' },
            { id: 'database', label: 'Veritabanı', icon: <Database className="w-3.5 h-3.5" />, color: 'teal', tip: 'Yüklü XML paketleri ve tüm yayın kayıtları' },
            { id: 'settings', label: 'Ayarlar', icon: <Settings className="w-3.5 h-3.5" />, color: 'amber', tip: 'Kanallar, logolar, kameralar, sütunlar ve güncellemeler' },
          ] as const
        ).map((item) => {
          const isAct = screen === item.id || (item.id === 'home' && screen === 'detail');
          return (
            <button
              key={item.id}
              data-nav-active={isAct ? 'true' : 'false'}
              onClick={() => {
                setScreen(item.id);
                setChannelMenuOpen(false);
              }}
              data-tip={item.tip}
              data-tip-pos="bottom"
              className={`lens-item inline-flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs sm:text-sm font-medium cursor-pointer ${
                isAct ? 'c-1' : 'c-2 hover:c-1'
              }`}
            >
              <IconBadge color={item.color} size="sm">
                {item.icon}
              </IconBadge>
              <span>{item.label}</span>
            </button>
          );
        })}
      </nav>

      <div className="flex items-center gap-2">
        <UpdateButton
          info={updateInfo}
          progress={updateProgress}
          updating={updating}
          onStartUpdate={handleStartUpdate}
        />
        <button
          onClick={handleToggleTheme}
          data-tip={dark ? 'Açık temaya geç' : 'Koyu temaya geç'}
          data-tip-pos="bottom"
          className="lg-specular p-2.5 rounded-xl app-card c-2 hover:c-1 cursor-pointer"
        >
          {dark ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
        </button>
        <button
          onClick={() => setScreen('wizard')}
          data-tip="Yeni XML dosyası veya klasör içe aktar (Ctrl+I)"
          data-tip-pos="bottom"
          className="lg-specular inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-medium app-card c-1 cursor-pointer"
        >
          <Upload className="w-4 h-4" />
          <span className="hidden sm:inline">XML İçe Aktar</span>
        </button>
        <button
          onClick={() => {
            setReportPersonFilter(null);
            setReportModalOpen(true);
          }}
          data-tip="Excel, Word veya Grafikli PDF raporu oluştur (Ctrl+R)"
          data-tip-pos="bottom"
          data-tip-align="right"
          className="lg-specular inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs sm:text-sm font-medium text-white cursor-pointer"
          style={{ background: 'var(--blue)' }}
        >
          <FileBarChart className="w-4 h-4" />
          <span>Rapor Oluştur</span>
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
              data-tip="Temayı değiştir"
              data-tip-pos="bottom"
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
            <button
              onClick={() => setScreen('home')}
              data-tip="Sihirbazı atla ve doğrudan ana özet ekranına geç"
              data-tip-pos="bottom"
              data-tip-align="right"
              className="lg-specular inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ background: 'var(--blue)' }}
            >
              <span>Özete Geç</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>

        <div className="text-center space-y-2 pt-2">
          <h1 className="text-3xl font-semibold m-0">XML dosyalarını içe aktarın veya arşivden devam edin</h1>
          <p className="text-sm c-2 m-0 max-w-xl mx-auto">
            İçeri aktarılan her XML dosyasından canlı bağlantılar, sunucu ve programlar, stüdyo konukları, röportajlar ve kamera kodları otomatik ayrıştırılır.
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
                ? 'Bırakın, XML dosyaları içe aktarılıyor'
                : 'XML dosyalarını veya klasörünü bu pencereye sürükleyin'}
            </div>
            <div className="text-xs c-3">
              Ardışık saatlik konuk ve program klipleri akıllı olarak tek oturumda birleştirilir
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
              onClick={async () => {
                const f = await api.pickFolder();
                if (f) handleImportPaths([f]);
              }}
              className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-medium app-subtle c-1 cursor-pointer hover:opacity-85"
            >
              <FolderOpen className="w-4 h-4" />
              <span>Klasör Seç (Toplu)</span>
            </button>
            <button
              onClick={() => setScreen('home')}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl text-sm font-medium c-2 hover:c-1 cursor-pointer"
            >
              <span>Şimdilik Geç</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </div>

        {totalClips > 0 && (
          <div className="app-card rounded-3xl p-6 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-center gap-4">
              <IconBadge color="teal">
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

  /* ==================== SCREEN: ANA ÖZET (EDITABLE CARDS & WIDGETS) ==================== */
  const renderHome = () => {
    const people = dashboard?.people ?? [];
    const programs = dashboard?.programs ?? [];
    const monthlyTotals = dashboard?.monthly_totals ?? Array(12).fill(0);
    const maxPersonTotal = Math.max(...people.map((p) => p.total), 1);
    const years = Array.from(new Set(['2026', ...(dashboard?.available_years ?? [])]));
    const countMap = Object.fromEntries((dashboard?.category_counts ?? []).map((c) => [c.id, c.count]));

    const moveCard = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= visibleCards.length) return;
      const copy = [...visibleCards];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      saveSummaryCards(copy);
    };

    const toggleSummaryCard = (id: string) => {
      if (visibleCards.includes(id)) {
        if (visibleCards.length <= 1) return notify('En az 1 özet kartı görünür olmalıdır');
        saveSummaryCards(visibleCards.filter((c) => c !== id));
      } else {
        saveSummaryCards([...visibleCards, id]);
      }
    };

    const addWidget = (kind: DashboardWidget['kind']) => {
      const titles: Record<DashboardWidget['kind'], string> = {
        area: 'Aylık Alan Grafiği',
        bar: 'Aylık Sütun Grafiği',
        heatmap: 'Kişi × Ay Isı Haritası',
        donut: 'Dağılım Halkası',
        top5: 'Öne Çıkanlar',
      };
      const w: DashboardWidget = {
        id: 'w_' + Date.now(),
        kind,
        title: titles[kind],
        span: kind === 'top5' ? 'narrow' : 'wide',
      };
      saveWidgets([...widgets, w]);
    };

    const removeWidget = (id: string) => {
      if (widgets.length <= 1) return notify('En az 1 grafik bileşeni kalmalıdır');
      saveWidgets(widgets.filter((w) => w.id !== id));
    };

    const moveWidget = (idx: number, dir: -1 | 1) => {
      const target = idx + dir;
      if (target < 0 || target >= widgets.length) return;
      const copy = [...widgets];
      [copy[idx], copy[target]] = [copy[target], copy[idx]];
      saveWidgets(copy);
    };

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1260px] mx-auto px-6 py-6 space-y-6 pb-16">
          {/* Clean Liquid Glass Search + Channel / Group / Year + Compact Layout Toggle */}
          <section className="app-card rounded-3xl p-4 sm:p-5 space-y-3.5 relative z-30">
            <div className="flex flex-wrap items-center gap-2">
              <LiquidSearch
                inputRef={searchInputRef}
                search={search}
                onSearchChange={setSearch}
                enabledDroplets={settings?.search_droplets ?? ['Kişiler', 'Programlar', 'Konuklar']}
                dashboard={dashboard}
                groups={groups}
                onQuickPreviewPerson={handleQuickPreviewPerson}
                onSelectProgramView={(term) => {
                  setCategory('sunucu');
                  setSearch(term);
                }}
                onSelectGroup={(gid) => setSelectedGroupId(gid)}
                onSelectCategory={(cid) => setCategory(cid)}
              />

              {/* Interruptible Channel Popover — Always mounted, zero jump! */}
              <div className="relative">
                <button
                  onClick={() => setChannelMenuOpen((o) => !o)}
                  data-tip="Aktif kanalları buradan anında seçebilirsiniz"
                  data-tip-pos="bottom"
                  className="lg-specular h-10 inline-flex items-center gap-2 px-3.5 rounded-2xl text-xs font-medium cursor-pointer"
                  style={{ background: 'var(--red-bg)', color: 'var(--red)' }}
                >
                  {singleActiveChannel?.logo_data ? (
                    <img src={singleActiveChannel.logo_data} alt="" className="w-4 h-4 rounded object-contain" />
                  ) : (
                    <Tv className="w-3.5 h-3.5" />
                  )}
                  <span>Kanal: {channelLabel}</span>
                  <ChevronDown className="w-3.5 h-3.5" />
                </button>
                {channelMenuOpen && (
                  <div className="fixed inset-0 z-40" onClick={() => setChannelMenuOpen(false)} />
                )}
                <div
                  className={`interrupt-popover glass-chrome absolute right-0 top-[calc(100%+8px)] w-64 rounded-2xl p-2 z-50 space-y-1 ${
                    channelMenuOpen ? 'open' : ''
                  }`}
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
                      <span className="flex items-center gap-2 truncate">
                        {ch.logo_data && (
                          <img src={ch.logo_data} alt="" className="w-4 h-4 rounded object-contain shrink-0" />
                        )}
                        <span className="truncate">{ch.name}</span>
                      </span>
                      <span
                        className="w-4 h-4 rounded flex items-center justify-center shrink-0"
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
                      + Yeni kanal veya logo ekle (Ayarlar)
                    </button>
                  </div>
                </div>
              </div>

              <select
                value={selectedGroupId ?? ''}
                onChange={(e) => setSelectedGroupId(e.target.value ? Number(e.target.value) : null)}
                data-tip="Oluşturduğunuz özel kişi gruplarına göre filtreler"
                data-tip-pos="bottom"
                className="h-10 px-3.5 rounded-2xl text-xs font-medium outline-none cursor-pointer"
                style={{ background: 'var(--indigo-bg)', color: 'var(--indigo)' }}
              >
                <option value="">Grup: Tüm Kişiler</option>
                {groups.map((g) => (
                  <option key={g.id} value={g.id}>
                    Grup: {g.name} ({g.members.length})
                  </option>
                ))}
              </select>

              <select
                value={selectedYear}
                onChange={(e) => setSelectedYear(e.target.value)}
                data-tip="Rapor yılını doğrudan buradan değiştirin"
                data-tip-pos="bottom"
                className="h-10 px-3.5 rounded-2xl text-xs font-medium app-subtle c-1 outline-none cursor-pointer"
              >
                <option value="Tümü">Yıl: Tümü</option>
                {years.map((y) => (
                  <option key={y} value={y}>
                    Yıl: {y}
                  </option>
                ))}
              </select>

              <button
                onClick={() => setEditHomeMode((m) => !m)}
                data-tip={editHomeMode ? 'Düzenlemeyi bitir' : 'Ekranı düzenle'}
                data-tip-pos="bottom"
                data-tip-align="right"
                aria-label={editHomeMode ? 'Düzenlemeyi bitir' : 'Ekranı düzenle'}
                className={`lg-specular w-10 h-10 rounded-2xl flex items-center justify-center shrink-0 cursor-pointer ${
                  editHomeMode ? 'text-white' : 'app-subtle c-2 hover:c-1'
                }`}
                style={editHomeMode ? { background: 'var(--blue)' } : undefined}
              >
                {editHomeMode ? <Check className="w-4 h-4" /> : <SlidersHorizontal className="w-4 h-4" />}
              </button>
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

            {/* Edit Mode Panel: Toggle Summary Cards & Add Chart Widgets */}
            {editHomeMode && (
              <div className="pt-3 border-t b-hair space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold c-1">Görünür Özet Kartlarını Seçin:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {ALL_CATEGORY_IDS.map((cid) => {
                      const active = visibleCards.includes(cid);
                      return (
                        <button
                          key={cid}
                          onClick={() => toggleSummaryCard(cid)}
                          className="px-2.5 py-1 rounded-lg text-xs font-medium cursor-pointer"
                          style={
                            active
                              ? { background: 'var(--blue-bg)', color: 'var(--blue)' }
                              : { background: 'var(--subtle)', color: 'var(--ink-3)' }
                          }
                        >
                          {active ? '✓ ' : '+ '}
                          {CATEGORY_META[cid].title}
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold c-1">Yeni Grafik / Bileşen Ekle:</span>
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        ['area', '+ Alan Grafiği'],
                        ['bar', '+ Sütun Grafiği'],
                        ['heatmap', '+ Isı Haritası'],
                        ['donut', '+ Dağılım Halkası'],
                        ['top5', '+ Öne Çıkanlar'],
                      ] as [DashboardWidget['kind'], string][]
                    ).map(([k, lbl]) => (
                      <button
                        key={k}
                        onClick={() => addWidget(k)}
                        className="px-2.5 py-1 rounded-lg text-xs font-medium app-subtle c-1 hover:opacity-80 cursor-pointer"
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}
          </section>

          {/* Customizable Summary Cards Grid */}
          <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            {visibleCards.map((cid, idx) => {
              const meta = CATEGORY_META[cid];
              if (!meta) return null;
              const on = category === cid;
              const count = countMap[cid] ?? 0;
              return (
                <div
                  key={cid}
                  onClick={() => !editHomeMode && setCategory(cid)}
                  className={`lg-specular app-card rounded-3xl p-5 text-left ${
                    !editHomeMode ? 'cursor-pointer' : ''
                  } ${on ? 'ring-2 ring-[var(--blue)]' : ''}`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <IconBadge color={meta.color}>{meta.icon}</IconBadge>
                    {editHomeMode ? (
                      <div className="flex items-center gap-1">
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            moveCard(idx, -1);
                          }}
                          className="p-1 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                        >
                          <ArrowLeft className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            moveCard(idx, 1);
                          }}
                          className="p-1 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                        >
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                        <button
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSummaryCard(cid);
                          }}
                          className="p-1 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ) : (
                      on && (
                        <span
                          className="text-[11px] font-medium px-2.5 py-1 rounded-full"
                          style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}
                        >
                          Aktif
                        </span>
                      )
                    )}
                  </div>
                  <div className="text-3xl font-semibold tabular c-1 mt-4">
                    {count.toLocaleString('tr-TR')}
                  </div>
                  <div className="text-sm font-medium c-1 mt-1">{meta.title}</div>
                  <div className="text-xs c-3 mt-0.5 truncate">{meta.sub}</div>
                </div>
              );
            })}
          </section>

          {category === 'sunucu' ? (() => {
            const byPresenter = new Map<
              string,
              { presenter: string; programs: Set<string>; broadcasts: number; live_count: number; guest_count: number }
            >();
            const byProgram = new Map<
              string,
              { program_name: string; presenters: Set<string>; broadcasts: number; live_count: number; guest_count: number }
            >();
            for (const pr of programs) {
              const pKey = pr.presenter || 'Belirtilmemiş';
              const pEntry = byPresenter.get(pKey) ?? {
                presenter: pKey,
                programs: new Set<string>(),
                broadcasts: 0,
                live_count: 0,
                guest_count: 0,
              };
              if (pr.program_name) pEntry.programs.add(pr.program_name);
              pEntry.broadcasts += pr.broadcasts;
              pEntry.live_count += pr.live_count;
              pEntry.guest_count += pr.guest_count;
              byPresenter.set(pKey, pEntry);

              const gKey = pr.program_name || 'Belirtilmemiş';
              const gEntry = byProgram.get(gKey) ?? {
                program_name: gKey,
                presenters: new Set<string>(),
                broadcasts: 0,
                live_count: 0,
                guest_count: 0,
              };
              if (pr.presenter) gEntry.presenters.add(pr.presenter);
              gEntry.broadcasts += pr.broadcasts;
              gEntry.live_count += pr.live_count;
              gEntry.guest_count += pr.guest_count;
              byProgram.set(gKey, gEntry);
            }
            const presenterRows = Array.from(byPresenter.values()).sort((a, b) => b.broadcasts - a.broadcasts);
            const programRows = Array.from(byProgram.values()).sort((a, b) => b.broadcasts - a.broadcasts);

            return (
              /* Presenter & Program Analysis View (3-way toggle: Sunucular / Programlar / Birleşik) */
              <section className="app-card rounded-3xl overflow-hidden">
                <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h2 className="text-base font-semibold m-0">Sunucu ve Program Analizi</h2>
                    <p className="text-xs c-3 mt-0.5 m-0">
                      Ardışık saatlik dilimler tek yayın oturumu olarak hesaplanır
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2.5">
                    <div className="p-0.5 rounded-xl app-subtle inline-flex gap-0.5 text-xs font-medium">
                      {(
                        [
                          ['sunucu', `Sunucular (${presenterRows.length})`],
                          ['program', `Programlar (${programRows.length})`],
                          ['birlesik', `Birleşik (${programs.length})`],
                        ] as ['sunucu' | 'program' | 'birlesik', string][]
                      ).map(([mode, lbl]) => (
                        <button
                          key={mode}
                          onClick={() => setProgramViewMode(mode)}
                          className={`px-3 py-1.5 rounded-lg cursor-pointer transition-colors ${
                            programViewMode === mode ? 'app-card c-1' : 'c-2 hover:c-1'
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <button
                      onClick={() => {
                        setReportPersonFilter(null);
                        setReportModalOpen(true);
                      }}
                      className="px-4 py-2 rounded-xl text-xs font-medium text-white cursor-pointer"
                      style={{ background: 'var(--indigo)' }}
                    >
                      Program Raporu Oluştur
                    </button>
                  </div>
                </div>
                <div className="overflow-x-auto scroll-clean">
                  <table className="w-full text-xs text-left border-collapse">
                    <thead>
                      <tr className="border-b b-hair c-3" style={{ background: 'var(--subtle)' }}>
                        {programViewMode === 'sunucu' && (
                          <>
                            <th className="py-3 px-6 font-medium">Sunucu</th>
                            <th className="py-3 px-4 font-medium">Sunduğu Programlar</th>
                          </>
                        )}
                        {programViewMode === 'program' && (
                          <>
                            <th className="py-3 px-6 font-medium">Program Adı</th>
                            <th className="py-3 px-4 font-medium">Sunucular</th>
                          </>
                        )}
                        {programViewMode === 'birlesik' && (
                          <>
                            <th className="py-3 px-6 font-medium">Sunucu</th>
                            <th className="py-3 px-4 font-medium">Program Adı</th>
                          </>
                        )}
                        <th className="py-3 px-4 font-medium text-right">Yayın Sayısı</th>
                        <th className="py-3 px-4 font-medium text-right">Canlı Bağlantı</th>
                        <th className="py-3 px-6 font-medium text-right">Konuk Oturumu</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y b-hair">
                      {programViewMode === 'sunucu' &&
                        presenterRows.slice(0, 80).map((row) => (
                          <tr key={row.presenter}>
                            <td className="py-3.5 px-6 font-semibold c-1 whitespace-nowrap">{row.presenter}</td>
                            <td className="py-3.5 px-4 c-2">
                              {Array.from(row.programs).join(', ')}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular font-semibold c-1">{row.broadcasts}</td>
                            <td className="py-3.5 px-4 text-right tabular" style={{ color: 'var(--red)' }}>
                              {row.live_count}
                            </td>
                            <td className="py-3.5 px-6 text-right tabular" style={{ color: 'var(--amber)' }}>
                              {row.guest_count}
                            </td>
                          </tr>
                        ))}
                      {programViewMode === 'program' &&
                        programRows.slice(0, 80).map((row) => (
                          <tr key={row.program_name}>
                            <td className="py-3.5 px-6 font-semibold c-1 whitespace-nowrap">{row.program_name}</td>
                            <td className="py-3.5 px-4 c-2">
                              {Array.from(row.presenters).join(', ')}
                            </td>
                            <td className="py-3.5 px-4 text-right tabular font-semibold c-1">{row.broadcasts}</td>
                            <td className="py-3.5 px-4 text-right tabular" style={{ color: 'var(--red)' }}>
                              {row.live_count}
                            </td>
                            <td className="py-3.5 px-6 text-right tabular" style={{ color: 'var(--amber)' }}>
                              {row.guest_count}
                            </td>
                          </tr>
                        ))}
                      {programViewMode === 'birlesik' &&
                        programs.slice(0, 80).map((pr, idx) => (
                          <tr key={idx}>
                            <td className="py-3.5 px-6 font-semibold c-1 whitespace-nowrap">{pr.presenter}</td>
                            <td className="py-3.5 px-4 c-2">{pr.program_name}</td>
                            <td className="py-3.5 px-4 text-right tabular font-semibold c-1">{pr.broadcasts}</td>
                            <td className="py-3.5 px-4 text-right tabular" style={{ color: 'var(--red)' }}>
                              {pr.live_count}
                            </td>
                            <td className="py-3.5 px-6 text-right tabular" style={{ color: 'var(--amber)' }}>
                              {pr.guest_count}
                            </td>
                          </tr>
                        ))}
                    </tbody>
                  </table>
                </div>
              </section>
            );
          })() : (
            <>
              {/* Customizable Dynamic Chart Widgets Grid */}
              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                {widgets.map((w, idx) => {
                  const colSpan =
                    w.span === 'narrow'
                      ? 'lg:col-span-4'
                      : w.span === 'half'
                        ? 'lg:col-span-6'
                        : 'lg:col-span-8';
                  return (
                    <div key={w.id} className={`${colSpan} app-card rounded-3xl p-6 space-y-4`}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div>
                          <h2 className="text-base font-semibold m-0">{w.title}</h2>
                          <p className="text-xs c-3 mt-0.5 m-0">
                            {w.kind === 'top5' ? 'Detay için isme tıklayın' : 'Seçili filtrelere göre anlık'}
                          </p>
                        </div>
                        <div className="flex items-center gap-1.5">
                          {w.kind !== 'top5' && !editHomeMode && (
                            <div className="p-0.5 rounded-xl app-subtle inline-flex gap-0.5 text-[11px] font-medium">
                              {(
                                [
                                  ['area', 'Alan'],
                                  ['bar', 'Sütun'],
                                  ['heatmap', 'Isı'],
                                  ['donut', 'Halka'],
                                ] as [ChartKind, string][]
                              ).map(([ck, cl]) => (
                                <button
                                  key={ck}
                                  onClick={() => {
                                    const copy = [...widgets];
                                    copy[idx] = { ...w, kind: ck };
                                    saveWidgets(copy);
                                  }}
                                  className={`px-2.5 py-1 rounded-lg cursor-pointer ${
                                    w.kind === ck ? 'app-card c-1' : 'c-2 hover:c-1'
                                  }`}
                                >
                                  {cl}
                                </button>
                              ))}
                            </div>
                          )}
                          {editHomeMode && (
                            <>
                              <button
                                onClick={() => moveWidget(idx, -1)}
                                className="p-1.5 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                              >
                                <ArrowLeft className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => moveWidget(idx, 1)}
                                className="p-1.5 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                              >
                                <ArrowRight className="w-3.5 h-3.5" />
                              </button>
                              <button
                                onClick={() => removeWidget(w.id)}
                                className="p-1.5 rounded-lg app-subtle c-2 hover:c-1 cursor-pointer"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </>
                          )}
                        </div>
                      </div>

                      {w.kind === 'top5' ? (
                        <div className="space-y-3.5">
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
                      ) : (
                        <InteractiveChart
                          kind={w.kind}
                          monthlyTotals={monthlyTotals}
                          people={people}
                          groups={groups}
                          onSelectPerson={handleOpenPerson}
                        />
                      )}
                    </div>
                  );
                })}
              </section>

              {/* Clickable Person List with Photos */}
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
                          <PersonAvatar
                            photoData={p.photo_data}
                            color={CATEGORY_META[category]?.color || 'red'}
                            fallback={CATEGORY_META[category]?.icon || <Radio className="w-5 h-5" />}
                          />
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

  /* ==================== SCREEN: KİŞİ DETAYI (WITH PHOTO UPLOAD!) ==================== */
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
            <div className="flex items-center gap-2">
              <button
                onClick={() => {
                  if (editingPerson) {
                    setEditingPerson(false);
                  } else {
                    setEditPersonName(personDetail.name);
                    setEditPersonLocation(personDetail.top_location || '');
                    setEditingPerson(true);
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium app-card c-1 cursor-pointer"
              >
                <Pencil className="w-4 h-4" />
                <span>{editingPerson ? 'Vazgeç' : 'Düzenle'}</span>
              </button>
              <button
                onClick={async () => {
                  const img = await api.pickImageFile();
                  if (!img) return;
                  try {
                    const dataUrl = await api.setPersonPhoto(personDetail.name, img);
                    setPersonDetail({ ...personDetail, photo_data: dataUrl });
                    await refreshDashboard();
                    notify('Kişi fotoğrafı kaydedildi');
                  } catch (e) {
                    notify(String(e));
                  }
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium app-card c-1 cursor-pointer"
              >
                <ImagePlus className="w-4 h-4" />
                <span>{personDetail.photo_data ? 'Fotoğrafı Değiştir' : 'Fotoğraf Ekle'}</span>
              </button>
              <button
                onClick={() => {
                  setReportPersonFilter(personDetail.name);
                  setReportModalOpen(true);
                }}
                className="inline-flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
                style={{ background: 'var(--blue)' }}
              >
                <FileBarChart className="w-4 h-4" />
                <span>Kişi Raporu Oluştur</span>
              </button>
            </div>
          </div>

          <div className="app-card rounded-3xl p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-6">
              <div className="flex items-center gap-4">
                <PersonAvatar
                  photoData={personDetail.photo_data}
                  color="red"
                  size="lg"
                  fallback={<Radio className="w-7 h-7" />}
                />
                <div>
                  <h1 className="text-2xl font-semibold m-0">{personDetail.name}</h1>
                  <p className="text-sm c-2 mt-1 m-0">
                    {personDetail.role} {personDetail.top_location ? `· ${personDetail.top_location}` : ''} · {selectedYear}
                  </p>
                </div>
              </div>
              <div className="flex items-center gap-8">
                <div>
                  <div className="text-xs c-3">Toplam</div>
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

            {editingPerson && (
              <div className="pt-4 border-t b-hair flex flex-wrap items-end gap-3">
                <div className="flex-1 min-w-[200px] space-y-1">
                  <label className="text-xs font-medium c-3 block">Ad Soyad</label>
                  <input
                    value={editPersonName}
                    onChange={(e) => setEditPersonName(e.target.value)}
                    placeholder="Kişi adı"
                    className="w-full px-3.5 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                  />
                </div>
                <div className="flex-1 min-w-[180px] space-y-1">
                  <label className="text-xs font-medium c-3 block">Konum</label>
                  <input
                    value={editPersonLocation}
                    onChange={(e) => setEditPersonLocation(e.target.value)}
                    placeholder="Konum bilgisi"
                    className="w-full px-3.5 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                  />
                </div>
                <button
                  onClick={async () => {
                    const nextName = editPersonName.trim();
                    const nextLoc = editPersonLocation.trim();
                    if (!nextName) return notify('Kişi adı boş olamaz');
                    try {
                      if (nextName !== personDetail.name) {
                        await api.renamePerson(personDetail.name, nextName);
                      }
                      if (nextLoc !== (personDetail.top_location || '')) {
                        await api.updatePersonLocation(nextName, nextLoc);
                      }
                      await loadMetadata();
                      const updated = await api.queryPersonDetail(nextName, buildQuery());
                      setPersonDetail(updated);
                      setEditingPerson(false);
                      notify('Kişi bilgileri güncellendi');
                    } catch (e) {
                      notify(String(e));
                    }
                  }}
                  className="px-5 py-2 rounded-xl text-sm font-medium text-white cursor-pointer"
                  style={{ background: 'var(--blue)' }}
                >
                  Kaydet
                </button>
              </div>
            )}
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
                <p className="text-xs c-3 mt-0.5 m-0">Tarih, kanal, sunucu ve program bilgileri</p>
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
                    <div className="font-medium c-1">{cl.date_str}</div>
                    <div className="c-3">{cl.channel}</div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </main>
      </>
    );
  };

  /* ==================== SCREEN: KİŞİ GRUPLARI + AKILLI ÖNERİLER ==================== */
  const renderGroups = () => {
    const activeGrp = groups.find((g) => g.id === selectedGroupManageId) || groups[0] || null;
    const knownMap = new Map<string, [string, number]>(
      knownPeople.map(([name, role, cnt]) => [name, [role, cnt]])
    );
    const gq = groupPeopleSearch.trim().toLocaleLowerCase('tr-TR');
    const aq = addMemberSearch.trim().toLocaleLowerCase('tr-TR');
    const activeMemberSet = new Set(activeGrp?.members ?? []);
    const currentMembers = (activeGrp?.members ?? [])
      .filter((name) => !gq || name.toLocaleLowerCase('tr-TR').includes(gq))
      .sort((a, b) => (knownMap.get(b)?.[1] ?? 0) - (knownMap.get(a)?.[1] ?? 0));
    const availableCandidates = knownPeople.filter(
      ([name]) => !activeMemberSet.has(name) && (!aq || name.toLocaleLowerCase('tr-TR').includes(aq))
    );

    const reloadGroupsAndSuggestions = async () => {
      const [nextGroups, nextSugs] = await Promise.all([api.listGroups(), api.suggestGroups()]);
      setGroups(nextGroups);
      setSuggestions(nextSugs);
      return nextGroups;
    };

    return (
      <>
        {renderTopBar()}
        <main className="max-w-[1180px] mx-auto px-6 py-6 space-y-6 pb-16">
          <div>
            <h1 className="text-2xl font-semibold m-0">Özel Kişi Grupları</h1>
            <p className="text-sm c-2 mt-1 m-0">
              Program bağlanılan şehir ve açıklamalara göre otomatik grup önerileri sunar; isterseniz kendi gruplarınızı da oluşturabilirsiniz.
            </p>
          </div>

          {/* Smart Auto-Group Suggestions Banner (auto-hides applied suggestions!) */}
          {suggestions.length > 0 && (
            <section className="app-card rounded-3xl p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="flex items-center gap-3">
                  <IconBadge color="indigo" size="sm">
                    <Sparkles className="w-4 h-4" />
                  </IconBadge>
                  <div>
                    <div className="text-sm font-semibold c-1">Akıllı Grup Önerileri</div>
                    <div className="text-xs c-3">
                      Şehir, ülke ve açıklamaya göre tespit edilen yeni grup önerileri
                    </div>
                  </div>
                </div>
                <button
                  onClick={async () => {
                    for (const s of suggestions) {
                      await api.applyGroupSuggestion(s.group_name, s.color, s.members);
                    }
                    const next = await reloadGroupsAndSuggestions();
                    if (next.length > 0 && !selectedGroupManageId) setSelectedGroupManageId(next[0].id);
                    notify('Tüm önerilen gruplar uygulandı');
                  }}
                  className="px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                  style={{ background: 'var(--indigo)' }}
                >
                  Tüm Önerileri Uygula
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
                {suggestions.map((s) => (
                  <div key={s.group_name} className="app-subtle rounded-2xl p-3.5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold c-1">{s.group_name}</div>
                      <div className="text-[11px] c-3 truncate">{s.reason}</div>
                      <div className="text-[11px] font-medium mt-1" style={{ color: `var(--${s.color})` }}>
                        {s.members.length} kişi önerildi
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        const created = await api.applyGroupSuggestion(s.group_name, s.color, s.members);
                        await reloadGroupsAndSuggestions();
                        setSelectedGroupManageId(created.id);
                        notify(`${s.group_name} grubu uygulandı`);
                      }}
                      className="px-3 py-1.5 rounded-xl text-xs font-medium app-card c-1 shrink-0 cursor-pointer hover:opacity-80"
                    >
                      Uygula
                    </button>
                  </div>
                ))}
              </div>
            </section>
          )}

          <div className="grid grid-cols-1 md:grid-cols-12 gap-6 items-start">
            <div className="md:col-span-4 space-y-4">
              <div className="app-card rounded-3xl p-4 space-y-3">
                <div className="text-xs font-semibold c-2">Yeni Grup Oluştur</div>
                <div className="flex gap-2">
                  <input
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    placeholder="Grup adı"
                    className="flex-1 px-3.5 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                  />
                  <button
                    onClick={async () => {
                      try {
                        const colors = ['indigo', 'teal', 'amber', 'blue', 'red', 'green'];
                        const created = await api.createGroup(newGroupName, colors[groups.length % colors.length]);
                        await reloadGroupsAndSuggestions();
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
                      onClick={() => {
                        setSelectedGroupManageId(g.id);
                        setAddingGroupMember(false);
                        setGroupPeopleSearch('');
                        setAddMemberSearch('');
                      }}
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
                        const next = await reloadGroupsAndSuggestions();
                        if (selectedGroupId === g.id) setSelectedGroupId(null);
                        setSelectedGroupManageId(next[0]?.id ?? null);
                        notify('Grup silindi');
                      }}
                      className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                {groups.length === 0 && (
                  <div className="p-6 text-xs c-3 text-center">Henüz grup yok. Yukarıdan öneri uygulayın veya yeni ekleyin.</div>
                )}
              </div>
            </div>

            <div className="md:col-span-8 app-card rounded-3xl overflow-hidden">
              {activeGrp ? (
                <>
                  <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-semibold m-0">
                        {activeGrp.name} Üyeleri ({activeGrp.members.length})
                      </h2>
                      <p className="text-xs c-3 mt-0.5 m-0">
                        Sadece bu gruptaki üyeler listelenir; üye ekleyip çıkarabilirsiniz
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl app-subtle">
                        <Search className="w-3.5 h-3.5 c-3" />
                        <input
                          value={groupPeopleSearch}
                          onChange={(e) => setGroupPeopleSearch(e.target.value)}
                          placeholder="Üye ara"
                          className="bg-transparent text-xs c-1 outline-none w-28"
                        />
                      </div>
                      <button
                        onClick={() => {
                          setAddingGroupMember((v) => !v);
                          setAddMemberSearch('');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-medium cursor-pointer ${
                          addingGroupMember ? 'text-white' : 'app-subtle c-1'
                        }`}
                        style={addingGroupMember ? { background: 'var(--green)' } : undefined}
                      >
                        <UserPlus className="w-3.5 h-3.5" />
                        <span>{addingGroupMember ? 'Eklemeyi Kapat' : 'Üye Ekle'}</span>
                      </button>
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

                  {/* Dedicated Add-Member Picker (shows ONLY non-members) */}
                  {addingGroupMember && (
                    <div className="px-6 py-4 border-b b-hair space-y-3" style={{ background: 'var(--subtle)' }}>
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <span className="text-xs font-semibold c-1">
                          Gruba Eklenecek Kişiyi Seçin ({availableCandidates.length})
                        </span>
                        <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl app-card">
                          <Search className="w-3.5 h-3.5 c-3" />
                          <input
                            value={addMemberSearch}
                            onChange={(e) => setAddMemberSearch(e.target.value)}
                            placeholder="Eklenecek kişi ara"
                            className="bg-transparent text-xs c-1 outline-none w-44"
                          />
                        </div>
                      </div>
                      <div className="max-h-56 overflow-y-auto scroll-clean divide-y b-hair rounded-2xl app-card">
                        {availableCandidates.slice(0, 60).map(([name, role, cnt]) => (
                          <div key={name} className="px-4 py-2.5 flex items-center justify-between gap-3">
                            <div className="min-w-0">
                              <div className="text-xs font-medium c-1 truncate">{name}</div>
                              <div className="text-[11px] c-3">
                                {role} · {cnt} kayıt
                              </div>
                            </div>
                            <button
                              onClick={async () => {
                                await api.toggleGroupMember(activeGrp.id, name);
                                await reloadGroupsAndSuggestions();
                              }}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-xs font-medium text-white shrink-0 cursor-pointer"
                              style={{ background: 'var(--green)' }}
                            >
                              <Plus className="w-3.5 h-3.5" />
                              <span>Ekle</span>
                            </button>
                          </div>
                        ))}
                        {availableCandidates.length === 0 && (
                          <div className="p-4 text-xs c-3 text-center">Eklenecek başka kişi bulunamadı</div>
                        )}
                      </div>
                    </div>
                  )}

                  {/* Members-only list */}
                  <div className="divide-y b-hair max-h-[500px] overflow-y-auto scroll-clean">
                    {currentMembers.map((name) => {
                      const info = knownMap.get(name);
                      return (
                        <div key={name} className="px-6 py-3 flex items-center justify-between gap-4">
                          <div className="min-w-0">
                            <div className="text-sm font-medium c-1 truncate">{name}</div>
                            <div className="text-xs c-3">
                              {info ? `${info[0]} · ${info[1]} kayıt` : 'Grup üyesi'}
                            </div>
                          </div>
                          <button
                            onClick={async () => {
                              await api.toggleGroupMember(activeGrp.id, name);
                              await reloadGroupsAndSuggestions();
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium app-subtle c-2 hover:c-1 shrink-0 cursor-pointer"
                          >
                            <UserMinus className="w-3.5 h-3.5" />
                            <span>Çıkar</span>
                          </button>
                        </div>
                      );
                    })}
                    {currentMembers.length === 0 && (
                      <div className="p-10 text-xs c-3 text-center">
                        Bu grupta henüz üye yok. Yukarıdaki Üye Ekle düğmesiyle kişi ekleyebilirsiniz.
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="p-10 text-sm c-3 text-center">Bir grup oluşturun veya yukarıdaki akıllı önerilerden birini uygulayın.</div>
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
              <span>XML İçe Aktar</span>
            </button>
          </div>
        </div>

        <section className="app-card rounded-3xl overflow-hidden">
          <div className="px-6 py-4 border-b b-hair">
            <h2 className="text-base font-semibold m-0">Yüklü XML Paketleri ({archives.length})</h2>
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
                    className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </section>

        <section className="app-card rounded-3xl overflow-hidden">
          <div className="px-6 py-4 border-b b-hair flex flex-wrap items-center justify-between gap-3">
            <span className="text-base font-semibold">Tüm Kayıtlar ({dbRecords.length})</span>
            <div className="flex items-center gap-2">
              <div className="flex items-center gap-2 px-3 py-2 rounded-xl app-subtle">
                <Search className="w-4 h-4 c-3" />
                <input
                  value={dbSearch}
                  onChange={(e) => setDbSearch(e.target.value)}
                  placeholder="Kayıt ara"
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
                  <th className="py-3 px-5 font-medium">Tarih</th>
                  <th className="py-3 px-4 font-medium">Kanal</th>
                  <th className="py-3 px-4 font-medium">Sunucu ve Program</th>
                  <th className="py-3 px-4 font-medium">Kişi ve Rol</th>
                  <th className="py-3 px-5 font-medium">Konum / Konu</th>
                </tr>
              </thead>
              <tbody className="divide-y b-hair">
                {dbRecords.map((cl, idx) => (
                  <tr key={idx}>
                    <td className="py-3 px-5 tabular whitespace-nowrap font-medium c-1">{cl.date_str}</td>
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

  /* ==================== SCREEN: GRAFİKLİ PDF ÖNİZLEME & YAZDIRMA ==================== */
  const renderPdfPreview = () => {
    const people = dashboard?.people ?? [];
    const programs = dashboard?.programs ?? [];
    const monthlyTotals = dashboard?.monthly_totals ?? Array(12).fill(0);

    return (
      <div className="max-w-[1000px] mx-auto px-6 py-8 space-y-6">
        <div className="flex items-center justify-between no-print">
          <button
            onClick={() => setScreen('home')}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-sm font-medium app-card c-1 cursor-pointer"
          >
            <ChevronLeft className="w-4 h-4" />
            <span>Ana Özete Dön</span>
          </button>
          <button
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl text-sm font-semibold text-white cursor-pointer"
            style={{ background: 'var(--blue)' }}
          >
            <Printer className="w-4 h-4" />
            <span>PDF Olarak Kaydet / Yazdır</span>
          </button>
        </div>

        <div className="app-card rounded-3xl p-8 space-y-8">
          <div className="flex items-center justify-between border-b b-hair pb-5">
            <div className="flex items-center gap-4">
              {singleActiveChannel?.logo_data && (
                <img src={singleActiveChannel.logo_data} alt="" className="w-12 h-12 rounded-xl object-contain" />
              )}
              <div>
                <h1 className="text-2xl font-semibold m-0 c-1">{pdfTitle}</h1>
                <p className="text-xs c-3 mt-1 m-0">
                  Yönetici Özet Raporu · Toplam {(dashboard?.grand_total ?? 0).toLocaleString('tr-TR')} kayıt
                </p>
              </div>
            </div>
            <div className="text-right text-xs c-3">
              <div>Kanal: {channelLabel}</div>
              <div>Yıl: {selectedYear}</div>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            <div className="app-subtle rounded-2xl p-5 space-y-3">
              <div className="text-sm font-semibold c-1">Aylık Dağılım Grafiği</div>
              <InteractiveChart
                kind="bar"
                monthlyTotals={monthlyTotals}
                people={people}
                groups={groups}
                onSelectPerson={() => {}}
              />
            </div>
            <div className="app-subtle rounded-2xl p-5 space-y-3">
              <div className="text-sm font-semibold c-1">Pay Dağılımı</div>
              <InteractiveChart
                kind="donut"
                monthlyTotals={monthlyTotals}
                people={people}
                groups={groups}
                onSelectPerson={() => {}}
              />
            </div>
          </div>

          <div>
            <h2 className="text-base font-semibold mb-3">Özet Tablo</h2>
            {category === 'sunucu' ? (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b b-hair c-3">
                    <th className="py-2 px-3">Sunucu</th>
                    <th className="py-2 px-3">Program</th>
                    <th className="py-2 px-3 text-right">Yayın</th>
                    <th className="py-2 px-3 text-right">Canlı</th>
                    <th className="py-2 px-3 text-right">Konuk</th>
                  </tr>
                </thead>
                <tbody className="divide-y b-hair">
                  {programs.slice(0, 25).map((pr, idx) => (
                    <tr key={idx}>
                      <td className="py-2 px-3 font-medium c-1">{pr.presenter}</td>
                      <td className="py-2 px-3 c-2">{pr.program_name}</td>
                      <td className="py-2 px-3 text-right tabular font-semibold">{pr.broadcasts}</td>
                      <td className="py-2 px-3 text-right tabular">{pr.live_count}</td>
                      <td className="py-2 px-3 text-right tabular">{pr.guest_count}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ) : (
              <table className="w-full text-xs text-left border-collapse">
                <thead>
                  <tr className="border-b b-hair c-3">
                    <th className="py-2 px-3">Kişi</th>
                    <th className="py-2 px-3">Konum</th>
                    <th className="py-2 px-3 text-right">Toplam</th>
                  </tr>
                </thead>
                <tbody className="divide-y b-hair">
                  {people.slice(0, 30).map((p) => (
                    <tr key={p.name}>
                      <td className="py-2 px-3 font-medium c-1">{p.name}</td>
                      <td className="py-2 px-3 c-2">{p.top_location}</td>
                      <td className="py-2 px-3 text-right tabular font-semibold">{p.total}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      </div>
    );
  };

  /* ==================== SCREEN: ZENGİN AYARLAR ==================== */
  const renderSettings = () => {
    const cq = camSearch.trim().toLowerCase();
    const filteredCams = cameras.filter(
      (c) => !cq || c.code.toLowerCase().includes(cq) || c.label.toLowerCase().includes(cq)
    );
    const cols = settings?.report_columns;

    const tabs: { id: SettingsTab; label: string; color: string; icon: React.ReactNode }[] = [
      { id: 'kanallar', label: 'Yayın Kanalları ve Logolar', color: 'red', icon: <Tv className="w-4 h-4" /> },
      { id: 'kameralar', label: 'Kamera Kodları (Otomatik)', color: 'teal', icon: <Camera className="w-4 h-4" /> },
      { id: 'rapor', label: 'Rapor Sütunları ve Oturum', color: 'green', icon: <FileBarChart className="w-4 h-4" /> },
      { id: 'medya', label: 'Fotoğraflar, Arama ve Kısayollar', color: 'blue', icon: <Keyboard className="w-4 h-4" /> },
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
                    <h2 className="text-xl font-semibold m-0">Yayın Kanalları ve Logolar</h2>
                    <p className="text-sm c-2 mt-1 m-0">
                      Kanalları yönetin ve her kanala özel PNG/JPG logo ekleyin. Logolar üst barda ve PDF raporlarda görünür.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl divide-y b-hair overflow-hidden">
                    {channels.map((ch) => {
                      const isEditing = editingChannelId === ch.id;
                      return (
                        <div key={ch.id} className="px-5 py-3.5 space-y-3">
                          <div className="flex flex-wrap items-center justify-between gap-4">
                            <div className="flex items-center gap-3 min-w-0">
                              {ch.logo_data ? (
                                <img src={ch.logo_data} alt="" className="w-9 h-9 rounded-lg object-contain app-subtle p-1" />
                              ) : (
                                <IconBadge color={ch.color || 'blue'} size="sm">
                                  <Tv className="w-4 h-4" />
                                </IconBadge>
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-medium c-1 truncate">{ch.name}</div>
                                <div className="text-xs c-3 truncate">{ch.desc_text || `Arama kalıbı: ${ch.pattern}`}</div>
                              </div>
                            </div>
                            <div className="flex items-center gap-2">
                              <button
                                onClick={() => {
                                  if (isEditing) {
                                    setEditingChannelId(null);
                                  } else {
                                    setEditingChannelId(ch.id);
                                    setEditChName(ch.name);
                                    setEditChPattern(ch.pattern);
                                    setEditChDesc(ch.desc_text);
                                  }
                                }}
                                data-tip="Kanal adını ve eşleşme kalıbını düzenle"
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg text-[11px] font-medium app-subtle c-1 cursor-pointer"
                              >
                                <Pencil className="w-3 h-3" />
                                <span>{isEditing ? 'Kapat' : 'Düzenle'}</span>
                              </button>
                              <button
                                onClick={async () => {
                                  const img = await api.pickImageFile();
                                  if (!img) return;
                                  try {
                                    await api.setChannelLogo(ch.id, img);
                                    setChannels(await api.listChannels());
                                    notify(`${ch.name} logosu kaydedildi`);
                                  } catch (e) {
                                    notify(String(e));
                                  }
                                }}
                                className="px-2.5 py-1.5 rounded-lg text-[11px] font-medium app-subtle c-1 cursor-pointer"
                              >
                                {ch.logo_data ? 'Logo Değiştir' : 'Logo Ekle'}
                              </button>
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
                                className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </div>

                          {isEditing && (
                            <div className="pt-3 border-t b-hair grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                              <div className="sm:col-span-4 space-y-1">
                                <label className="text-[11px] font-medium c-3 block">Kanal Adı</label>
                                <input
                                  value={editChName}
                                  onChange={(e) => setEditChName(e.target.value)}
                                  placeholder="Kanal adı"
                                  className="w-full px-3 py-1.5 rounded-xl text-xs app-subtle c-1 outline-none"
                                />
                              </div>
                              <div className="sm:col-span-4 space-y-1">
                                <label className="text-[11px] font-medium c-3 block">XML Eşleşme Kelimesi</label>
                                <input
                                  value={editChPattern}
                                  onChange={(e) => setEditChPattern(e.target.value)}
                                  placeholder="XML eşleşme kelimesi"
                                  className="w-full px-3 py-1.5 rounded-xl text-xs app-subtle c-1 outline-none"
                                />
                              </div>
                              <div className="sm:col-span-4 space-y-1">
                                <label className="text-[11px] font-medium c-3 block">Açıklama</label>
                                <div className="flex gap-1.5">
                                  <input
                                    value={editChDesc}
                                    onChange={(e) => setEditChDesc(e.target.value)}
                                    placeholder="Açıklama"
                                    className="flex-1 min-w-0 px-3 py-1.5 rounded-xl text-xs app-subtle c-1 outline-none"
                                  />
                                  <button
                                    onClick={async () => {
                                      try {
                                        await api.updateChannel(ch.id, editChName, editChPattern, editChDesc);
                                        setChannels(await api.listChannels());
                                        setEditingChannelId(null);
                                        await refreshDashboard();
                                        notify('Kanal bilgileri güncellendi');
                                      } catch (e) {
                                        notify(String(e));
                                      }
                                    }}
                                    className="px-3.5 py-1.5 rounded-xl text-xs font-medium text-white shrink-0 cursor-pointer"
                                    style={{ background: 'var(--blue)' }}
                                  >
                                    Kaydet
                                  </button>
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  <div className="app-card rounded-3xl p-4 flex flex-wrap gap-2.5">
                    <input
                      value={newChannelName}
                      onChange={(e) => setNewChannelName(e.target.value)}
                      placeholder="Kanal adı"
                      className="flex-1 min-w-[160px] px-4 py-2 rounded-xl text-sm app-subtle c-1 outline-none"
                    />
                    <input
                      value={newChannelPattern}
                      onChange={(e) => setNewChannelPattern(e.target.value)}
                      placeholder="XML eşleşme kelimesi"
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
                      XML dosyalarındaki tüm kamera numaraları otomatik algılanır. Tekrar ekleme engellidir.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl px-5 py-4 flex items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-medium c-1">
                        Ham 3G / 4G / 5G saha kayıtlarını yayın raporundan hariç tut
                      </div>
                      <div className="text-xs c-3">
                        Açıkken sadece ana yayın kayıtları sayılır, aşağıdan tekil kamera dahil edebilirsiniz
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
                      <span className="text-sm font-semibold">Algılanan Kameralar ({cameras.length})</span>
                      <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl app-subtle">
                        <Search className="w-3.5 h-3.5 c-3" />
                        <input
                          value={camSearch}
                          onChange={(e) => setCamSearch(e.target.value)}
                          placeholder="Kamera ara"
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
                            <th className="py-2.5 px-4 font-medium text-right">İşlem</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y b-hair">
                          {filteredCams.map((cam) => {
                            const isEditCam = editingCamCode === cam.code;
                            return (
                              <tr key={cam.code}>
                                <td className="py-2.5 px-5 font-semibold tabular c-1">{cam.code}</td>
                                <td className="py-2.5 px-4 c-2">
                                  {isEditCam ? (
                                    <div className="flex items-center gap-1.5">
                                      <input
                                        value={editCamLabel}
                                        onChange={(e) => setEditCamLabel(e.target.value)}
                                        placeholder="Bölge veya etiket"
                                        className="px-2.5 py-1 rounded-lg text-xs app-subtle c-1 outline-none flex-1"
                                      />
                                      <button
                                        onClick={async () => {
                                          await api.updateCamera(cam.code, editCamLabel.trim(), cam.excluded);
                                          setCameras(await api.listCameras());
                                          setEditingCamCode(null);
                                          notify(`${cam.code} etiketi güncellendi`);
                                        }}
                                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium text-white cursor-pointer"
                                        style={{ background: 'var(--blue)' }}
                                      >
                                        Kaydet
                                      </button>
                                    </div>
                                  ) : (
                                    cam.label || 'Otomatik algılandı'
                                  )}
                                </td>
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
                                <td className="py-2.5 px-4 text-right whitespace-nowrap">
                                  <button
                                    onClick={() => {
                                      if (isEditCam) {
                                        setEditingCamCode(null);
                                      } else {
                                        setEditingCamCode(cam.code);
                                        setEditCamLabel(cam.label);
                                      }
                                    }}
                                    className="p-1.5 rounded-lg c-3 hover:c-1 cursor-pointer"
                                  >
                                    <Pencil className="w-3.5 h-3.5" />
                                  </button>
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
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                    <div className="px-5 py-3.5 border-t b-hair flex flex-wrap gap-2" style={{ background: 'var(--subtle)' }}>
                      <input
                        value={newCamCode}
                        onChange={(e) => setNewCamCode(e.target.value)}
                        placeholder="Kamera kodu"
                        className="w-32 px-3 py-1.5 rounded-xl text-xs app-card c-1 outline-none"
                      />
                      <input
                        value={newCamLabel}
                        onChange={(e) => setNewCamLabel(e.target.value)}
                        placeholder="Bölge veya etiket"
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

              {settingsTab === 'rapor' && cols && (
                <>
                  <div>
                    <h2 className="text-xl font-semibold m-0">Rapor Sütunları ve Akıllı Oturum Birleştirme</h2>
                    <p className="text-sm c-2 mt-1 m-0">
                      Saatlik kliplerde tekrarlanan stüdyo konuklarını ve uzun programları akıllı olarak tek oturum sayın, raporda görünecek sütunları özelleştirin.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl divide-y b-hair">
                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Ardışık saatlik konuk ve program yayınlarını tek oturum say</div>
                        <div className="text-xs c-3">
                          Gece yarısını aşan veya saatlerce süren programlarda aynı konuk ve sunucu tek yayın olarak sayılır
                        </div>
                      </div>
                      <Switch
                        checked={settings?.merge_consecutive_sessions ?? true}
                        onCheckedChange={async (checked) => {
                          await api.updateSetting('merge_consecutive_sessions', checked ? 'true' : 'false');
                          setSettings(await api.getSettings());
                        }}
                      />
                    </div>
                    <div className="px-5 py-4 space-y-3">
                      <div className="text-sm font-medium c-1">Özet Sayfası Ek Sütunları</div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ['summary_location', 'Konum Sütunu'],
                            ['summary_groups', 'Grup Sütunu'],
                          ] as [keyof ReportColumnsConfig, string][]
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            onClick={() => saveReportColumns({ ...cols, [k]: !cols[k] })}
                            className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                            style={
                              cols[k]
                                ? { background: 'var(--blue-bg)', color: 'var(--blue)' }
                                : { background: 'var(--subtle)', color: 'var(--ink-3)' }
                            }
                          >
                            {cols[k] ? '✓ ' : '+ '}
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                    <div className="px-5 py-4 space-y-3">
                      <div className="text-sm font-medium c-1">Detay Sayfası Sütunları</div>
                      <div className="text-xs c-3">
                        Klip Başlangıç Saati ve Klip Süresi yanıltıcı olabileceği için varsayılan olarak kapalıdır
                      </div>
                      <div className="flex flex-wrap gap-2">
                        {(
                          [
                            ['detail_date', 'Tarih'],
                            ['detail_channel', 'Kanal'],
                            ['detail_presenter', 'Sunucu'],
                            ['detail_program', 'Program'],
                            ['detail_person', 'Kişi'],
                            ['detail_role', 'Rol'],
                            ['detail_location', 'Konum'],
                            ['detail_snippet', 'Açıklama'],
                            ['detail_clip_time', 'Klip Saati (İsteğe Bağlı)'],
                            ['detail_clip_duration', 'Klip Süresi (İsteğe Bağlı)'],
                          ] as [keyof ReportColumnsConfig, string][]
                        ).map(([k, lbl]) => (
                          <button
                            key={k}
                            onClick={() => saveReportColumns({ ...cols, [k]: !cols[k] })}
                            className="px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                            style={
                              cols[k]
                                ? { background: 'var(--blue-bg)', color: 'var(--blue)' }
                                : { background: 'var(--subtle)', color: 'var(--ink-3)' }
                            }
                          >
                            {cols[k] ? '✓ ' : '+ '}
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'medya' && (
                <>
                  <div>
                    <h2 className="text-xl font-semibold m-0">Toplu Fotoğraf Eşleme ve Masaüstü Kısayolları</h2>
                    <p className="text-sm c-2 mt-1 m-0">
                      Kişilere tek tek fotoğraf yüklemek yerine, ad-soyad ile adlandırılmış fotoğraf klasörünüzü tek tıkla eşleyebilirsiniz.
                    </p>
                  </div>
                  <div className="app-card rounded-3xl p-5 flex flex-wrap items-center justify-between gap-4">
                    <div>
                      <div className="text-sm font-semibold c-1">Fotoğraf Klasöründen Toplu Eşle</div>
                      <div className="text-xs c-3 mt-0.5">
                        Klasördeki ad-soyad eşleşen görseller veritabanındaki kişilere otomatik atanır
                      </div>
                    </div>
                    <button
                      onClick={async () => {
                        const folder = await api.pickFolder();
                        if (!folder) return;
                        try {
                          const res = await api.importPhotoFolder(folder);
                          await refreshDashboard();
                          notify(`${res.total_files} görsel tarandı, ${res.matched} kişi otomatik eşlendi`);
                        } catch (e) {
                          notify(String(e));
                        }
                      }}
                      className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
                      style={{ background: 'var(--blue)' }}
                    >
                      <ImagePlus className="w-4 h-4" />
                      <span>Klasör Seç ve Eşle</span>
                    </button>
                  </div>
                  <div className="app-card rounded-3xl p-5 space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <div className="text-sm font-semibold c-1">Arama Katman Damlacıkları</div>
                        <div className="text-xs c-3 mt-0.5">
                          Arama çubuğuna odaklandığınızda sağ uçta beliren hızlı katman simgelerini seçin veya gizleyin
                        </div>
                      </div>
                      <button
                        onClick={() => saveSearchDroplets([])}
                        className="px-3 py-1.5 rounded-xl text-xs font-medium app-subtle c-2 hover:c-1 cursor-pointer"
                      >
                        Hepsini Gizle
                      </button>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {ALL_SEARCH_DROPLETS.map((d) => {
                        const Icon = d.icon;
                        const activeList = settings?.search_droplets ?? ['Kişiler', 'Programlar', 'Konuklar'];
                        const on = activeList.includes(d.id);
                        return (
                          <button
                            key={d.id}
                            onClick={() => {
                              const next = on
                                ? activeList.filter((x) => x !== d.id)
                                : [...activeList, d.id];
                              saveSearchDroplets(next);
                            }}
                            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-medium cursor-pointer"
                            style={
                              on
                                ? { background: `var(--${d.color}-bg)`, color: `var(--${d.color})` }
                                : { background: 'var(--subtle)', color: 'var(--ink-3)' }
                            }
                          >
                            <Icon className="w-3.5 h-3.5" />
                            <span>{d.id}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>
                  <div className="app-card rounded-3xl p-5 space-y-3">
                    <div className="text-sm font-semibold c-1">Klavye Kısayolları</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                      {[
                        ['Ctrl + K', 'Hızlı arama kutusuna odaklan'],
                        ['Ctrl + I', 'XML İçe Aktar ekranını aç'],
                        ['Ctrl + R', 'Rapor Oluştur penceresini aç'],
                        ['Ctrl + ,', 'Ayarlar ekranını aç'],
                        ['Esc', 'Açık pencereyi kapat veya geri dön'],
                      ].map(([k, d]) => (
                        <div key={k} className="app-subtle rounded-xl px-3.5 py-2.5 flex items-center justify-between">
                          <span className="c-2">{d}</span>
                          <kbd className="px-2 py-0.5 rounded-md app-card font-semibold c-1">{k}</kbd>
                        </div>
                      ))}
                    </div>
                  </div>
                </>
              )}

              {settingsTab === 'yedek' && (
                <>
                  <h2 className="text-xl font-semibold m-0">Otomatik Güncelleme, Kurulum ve Yedekleme</h2>
                  <div className="app-card rounded-3xl divide-y b-hair">
                    <div className="px-5 py-4 flex flex-wrap items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">
                          Mevcut Sürüm: v{updateInfo?.current_version ?? '2.2.2'}
                        </div>
                        <div className="text-xs c-3">
                          {updateInfo?.has_update
                            ? `Yeni sürüm hazır: v${updateInfo.latest_version}`
                            : 'GitHub Sürümler üzerinden tek tıkla arka plan güncellemesi'}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        {updateInfo?.has_update && (
                          <button
                            onClick={handleStartUpdate}
                            disabled={updating}
                            className="lg-specular px-4 py-2 rounded-xl text-xs font-semibold text-white cursor-pointer"
                            style={{ background: 'var(--green)' }}
                          >
                            {updating ? 'Güncelleniyor...' : `v${updateInfo.latest_version} Kur`}
                          </button>
                        )}
                        <button
                          onClick={handleManualCheckUpdate}
                          disabled={checkingUpdate}
                          className="lg-specular inline-flex items-center gap-1.5 px-4 py-2 rounded-xl text-xs font-medium app-subtle c-1 cursor-pointer"
                        >
                          <RefreshCw className={`w-3.5 h-3.5 ${checkingUpdate ? 'animate-spin' : ''}`} />
                          <span>{checkingUpdate ? 'Denetleniyor...' : 'Güncellemeleri Denetle'}</span>
                        </button>
                      </div>
                    </div>

                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Açılışta Sessiz Güncelleme Denetimi</div>
                        <div className="text-xs c-3">
                          Yeni sürüm bulunduğunda üst çubukta tek tıkla Güncelle düğmesi belirir
                        </div>
                      </div>
                      <Switch
                        checked={settings?.auto_check_updates ?? true}
                        onCheckedChange={async (checked) => {
                          await api.updateSetting('auto_check_updates', checked ? 'true' : 'false');
                          setSettings(await api.getSettings());
                        }}
                      />
                    </div>

                    <div className="px-5 py-4 flex items-center justify-between gap-4">
                      <div>
                        <div className="text-sm font-medium c-1">Güncellemelerde Veri Koruması</div>
                        <div className="text-xs c-3">
                          Veritabanı, logolar, kişi fotoğrafları ve gruplar kullanıcı klasöründe saklanır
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
                          Tüm arşivi, grupları ve görselleri başka bilgisayara tek dosya ile taşıyın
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

  const reportMeta = buildReportMeta(reportPersonFilter);

  return (
    <div className={`app-canvas transition-colors ${dark ? 'mode-dark' : 'mode-light'}`}>
      {screen === 'wizard' && renderWizard()}
      {screen === 'home' && renderHome()}
      {screen === 'detail' && renderDetail()}
      {screen === 'groups' && renderGroups()}
      {screen === 'database' && renderDatabase()}
      {screen === 'settings' && renderSettings()}
      {screen === 'pdf_preview' && renderPdfPreview()}

      {settings && (
        <ReportModal
          open={reportModalOpen}
          onClose={() => setReportModalOpen(false)}
          defaultFilenameBase={reportMeta.filenameBase}
          reportTitle={reportMeta.title}
          category={category}
          personFilter={reportPersonFilter}
          includeDetail={settings.include_detail_sheet}
          onChangeIncludeDetail={async (v) => {
            await api.updateSetting('include_detail_sheet', v ? 'true' : 'false');
            setSettings({ ...settings, include_detail_sheet: v });
          }}
          columns={settings.report_columns}
          onChangeColumns={saveReportColumns}
          onRunExport={handleRunExport}
          activeChannel={singleActiveChannel}
          dashboard={dashboard}
          activeGroup={groups.find((g) => g.id === selectedGroupId) ?? null}
        />
      )}

      {/* Interruptible Slide-Over Quick Preview Drawer (always mounted, zero jump) */}
      <div
        onClick={() => setDrawerOpen(false)}
        className={`interrupt-drawer-bg fixed inset-0 z-40 no-print ${drawerOpen ? 'open' : ''}`}
        style={{ background: 'rgba(0,0,0,0.26)' }}
      />
      <aside
        className={`interrupt-drawer fixed right-4 top-16 bottom-4 w-[390px] max-w-[calc(100vw-32px)] z-50 glass-chrome rounded-3xl p-5 flex flex-col justify-between no-print ${
          drawerOpen ? 'open' : ''
        }`}
      >
        <div className="flex items-start justify-between gap-3 pb-3 border-b b-hair">
          <div className="min-w-0">
            <div className="text-[11px] c-3">Hızlı Önizleme</div>
            <div className="text-base font-semibold c-1 truncate">
              {drawerDetail?.name ?? 'Yükleniyor...'}
            </div>
            {drawerDetail && (
              <div className="text-xs c-2">
                {drawerDetail.total} kayıt {drawerDetail.top_location ? `· ${drawerDetail.top_location}` : ''}
              </div>
            )}
          </div>
          <button
            onClick={() => setDrawerOpen(false)}
            className="p-1.5 rounded-xl app-subtle c-2 hover:c-1 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto scroll-clean py-3 space-y-2">
          {(drawerDetail?.clips ?? []).slice(0, 12).map((cl, idx) => (
            <div key={idx} className="app-card rounded-2xl p-3 space-y-1 text-xs">
              <div className="flex items-center justify-between c-3 tabular">
                <span>{cl.date_str}</span>
                <span>{cl.channel}</span>
              </div>
              <div className="font-medium c-1 truncate">
                {cl.presenter ? `${cl.presenter} · ${cl.program_name}` : cl.clip_name}
              </div>
              <div className="c-2 truncate">{cl.snippet || cl.location || cl.role}</div>
            </div>
          ))}
        </div>

        {drawerDetail && (
          <div className="pt-3 border-t b-hair flex gap-2">
            <button
              onClick={() => handleOpenPerson(drawerDetail.name)}
              className="lg-specular flex-1 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer"
              style={{ background: 'var(--blue)' }}
            >
              Tam Kişi Sayfasına Git →
            </button>
          </div>
        )}
      </aside>

      {/* Startup Update Notice ("v2.1.0 kuruldu · Yenilikler" or failure alert) */}
      {startupNotice && (
        <div className="fixed bottom-6 right-6 z-50 glass-chrome rounded-2xl px-4 py-3 flex items-center gap-3 max-w-sm no-print">
          <div
            className="w-8 h-8 rounded-xl flex items-center justify-center shrink-0 font-semibold"
            style={
              startupNotice.failed_reason
                ? { background: 'var(--red-bg)', color: 'var(--red)' }
                : { background: 'var(--green-bg)', color: 'var(--green)' }
            }
          >
            {startupNotice.failed_reason ? '!' : '✓'}
          </div>
          <div className="text-xs min-w-0 flex-1">
            <div className="font-semibold c-1">
              {startupNotice.failed_reason
                ? 'Güncelleme kurulamadı'
                : `v${startupNotice.just_installed_version} kuruldu`}
            </div>
            <div className="c-3 truncate">
              {startupNotice.failed_reason || 'Veritabanınız ve ayarlarınız korundu'}
            </div>
          </div>
          {!startupNotice.failed_reason && (
            <button
              onClick={() => {
                api.openExternalUrl(startupNotice.release_url).catch(() => {});
                setStartupNotice(null);
              }}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-semibold cursor-pointer shrink-0"
              style={{ background: 'var(--blue-bg)', color: 'var(--blue)' }}
            >
              <span>Yenilikler</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          )}
          <button
            onClick={() => setStartupNotice(null)}
            className="p-1 rounded-lg c-3 hover:c-1 cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {toastMsg && (
        <div
          className="fixed bottom-6 left-1/2 -translate-x-1/2 z-50 px-5 py-2.5 rounded-2xl text-xs font-medium text-white shadow-xl no-print"
          style={{ background: '#1d1d1f' }}
        >
          {toastMsg}
        </div>
      )}
    </div>
  );
}

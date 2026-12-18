import React, { useState } from 'react';
import { FileSpreadsheet, FileText, Printer, X } from 'lucide-react';
import { Switch } from 'glisse';
import type { ChannelConfig, DashboardResponse, PersonGroup, ReportColumnsConfig } from '../types';

export type ReportFormat = 'xlsx' | 'docx' | 'pdf';

interface ReportModalProps {
  open: boolean;
  onClose: () => void;
  defaultFilenameBase: string;
  reportTitle: string;
  category: string;
  personFilter: string | null;
  includeDetail: boolean;
  onChangeIncludeDetail: (v: boolean) => void;
  columns: ReportColumnsConfig;
  onChangeColumns: (c: ReportColumnsConfig) => void;
  onRunExport: (format: ReportFormat, filenameBase: string, title: string, includeDetail: boolean) => void;
  activeChannel: ChannelConfig | null;
  dashboard: DashboardResponse | null;
  activeGroup: PersonGroup | null;
}

export const ReportModal: React.FC<ReportModalProps> = ({
  open,
  onClose,
  defaultFilenameBase,
  reportTitle,
  category,
  personFilter,
  includeDetail,
  onChangeIncludeDetail,
  columns,
  onChangeColumns,
  onRunExport,
}) => {
  const [format, setFormat] = useState<ReportFormat>('xlsx');
  const [customTitle, setCustomTitle] = useState(reportTitle);
  const [filenameBase, setFilenameBase] = useState(defaultFilenameBase);

  React.useEffect(() => {
    if (open) {
      setCustomTitle(reportTitle);
      setFilenameBase(defaultFilenameBase);
    }
  }, [open, reportTitle, defaultFilenameBase]);

  if (!open) return null;

  const formats: { id: ReportFormat; title: string; sub: string; icon: React.ReactNode; color: string }[] = [
    {
      id: 'xlsx',
      title: 'Detaylı Excel (.xlsx)',
      sub: 'Formüllü aylık Özet matrisi + seçtiğiniz sütunlarla Detay sayfası',
      icon: <FileSpreadsheet className="w-5 h-5" />,
      color: 'green',
    },
    {
      id: 'pdf',
      title: 'Grafikli PDF Rapor',
      sub: 'Detaysız, yönetici sunumuna hazır grafikler ve özet tablo',
      icon: <Printer className="w-5 h-5" />,
      color: 'red',
    },
    {
      id: 'docx',
      title: 'Word Belgesi (.docx)',
      sub: 'Düzenlenebilir temiz Türkçe tablolar ve özet başlık',
      icon: <FileText className="w-5 h-5" />,
      color: 'blue',
    },
  ];

  const toggleCol = (key: keyof ReportColumnsConfig) => {
    onChangeColumns({ ...columns, [key]: !columns[key] });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 no-print" style={{ background: 'rgba(0,0,0,0.42)' }}>
      <div className="glass-chrome rounded-3xl w-full max-w-[640px] max-h-[90vh] overflow-y-auto scroll-clean p-6 space-y-5">
        <div className="flex items-start justify-between gap-4 pb-3 border-b b-hair">
          <div>
            <h2 className="text-lg font-semibold m-0 c-1">Rapor Oluştur</h2>
            <p className="text-xs c-3 mt-0.5 m-0">
              {personFilter ? `${personFilter} için özel rapor` : 'Aktif filtre ve görünüm için çıktı biçimini seçin'}
            </p>
          </div>
          <button onClick={onClose} className="p-2 rounded-xl app-subtle c-2 hover:c-1 cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Format Picker */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          {formats.map((f) => {
            const on = format === f.id;
            return (
              <button
                key={f.id}
                onClick={() => setFormat(f.id)}
                className={`app-card rounded-2xl p-4 text-left space-y-2.5 transition-all cursor-pointer ${
                  on ? 'ring-2 ring-[var(--blue)]' : 'hover:opacity-85'
                }`}
              >
                <div
                  className="w-10 h-10 rounded-xl flex items-center justify-center"
                  style={{ background: `var(--${f.color}-bg)`, color: `var(--${f.color})` }}
                >
                  {f.icon}
                </div>
                <div className="text-sm font-semibold c-1">{f.title}</div>
                <div className="text-[11px] c-3 leading-snug">{f.sub}</div>
              </button>
            );
          })}
        </div>

        {/* Dynamic Title & Filename */}
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div className="space-y-1">
            <label className="text-xs font-medium c-2 block">Rapor Başlığı</label>
            <input
              value={customTitle}
              onChange={(e) => setCustomTitle(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-xs app-card c-1 outline-none"
            />
          </div>
          <div className="space-y-1">
            <label className="text-xs font-medium c-2 block">Dosya Adı (Otomatik Oluşturuldu)</label>
            <input
              value={filenameBase}
              onChange={(e) => setFilenameBase(e.target.value)}
              className="w-full px-3.5 py-2 rounded-xl text-xs app-card c-1 outline-none"
            />
          </div>
        </div>

        {/* Detail & Column Options for Excel */}
        {format === 'xlsx' && category !== 'sunucu' && (
          <div className="app-card rounded-2xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-semibold c-1">Detay Sayfasını Dahil Et</div>
                <div className="text-[11px] c-3">İkinci sayfada eşleşen yayın kayıtlarını listeler</div>
              </div>
              <Switch checked={includeDetail} onCheckedChange={onChangeIncludeDetail} />
            </div>

            {includeDetail && (
              <div className="pt-2 border-t b-hair space-y-2">
                <div className="text-[11px] font-medium c-3">Detay Sayfası Sütunları</div>
                <div className="flex flex-wrap gap-1.5">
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
                      ['detail_clip_time', 'Klip Saati'],
                      ['detail_clip_duration', 'Klip Süresi'],
                    ] as [keyof ReportColumnsConfig, string][]
                  ).map(([k, lbl]) => {
                    const active = columns[k];
                    return (
                      <button
                        key={k}
                        onClick={() => toggleCol(k)}
                        className="px-2.5 py-1 rounded-lg text-[11px] font-medium cursor-pointer transition-colors"
                        style={
                          active
                            ? { background: 'var(--blue-bg)', color: 'var(--blue)' }
                            : { background: 'var(--subtle)', color: 'var(--ink-3)' }
                        }
                      >
                        {active ? '✓ ' : '+ '}
                        {lbl}
                      </button>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        )}

        <div className="flex items-center justify-end gap-2.5 pt-2 border-t b-hair">
          <button onClick={onClose} className="px-4 py-2 rounded-xl text-xs font-medium app-subtle c-1 cursor-pointer">
            Vazgeç
          </button>
          <button
            onClick={() => onRunExport(format, filenameBase, customTitle, includeDetail)}
            className="px-5 py-2.5 rounded-xl text-xs font-semibold text-white cursor-pointer hover:opacity-90"
            style={{ background: 'var(--blue)' }}
          >
            {format === 'pdf'
              ? 'Grafikli PDF Önizle ve Kaydet'
              : format === 'docx'
                ? 'Word (.docx) Olarak Kaydet'
                : 'Excel (.xlsx) Olarak Kaydet'}
          </button>
        </div>
      </div>
    </div>
  );
};

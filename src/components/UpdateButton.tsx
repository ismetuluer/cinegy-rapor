import React from 'react';
import { ArrowDown } from 'lucide-react';
import type { UpdateInfo, UpdateProgress } from '../types';

interface UpdateButtonProps {
  info: UpdateInfo | null;
  progress: UpdateProgress | null;
  updating: boolean;
  onStartUpdate: () => void;
}

export const UpdateButton: React.FC<UpdateButtonProps> = ({
  info,
  progress,
  updating,
  onStartUpdate,
}) => {
  if (!info || !info.has_update) return null;

  const pct = progress?.percent ?? 0;
  let label = `Güncelle · v${info.latest_version}`;
  if (updating) {
    if (progress?.stage === 'verifying') label = 'SHA-256 doğrulanıyor...';
    else if (progress?.stage === 'installing') label = 'Yeniden başlatılıyor...';
    else label = `İndiriliyor %${pct}`;
  }

  return (
    <div className={`merge-wrap ${updating ? 'merged' : 'separated'}`}>
      <button
        onClick={onStartUpdate}
        disabled={updating}
        data-tip={
          info.can_self_update
            ? 'Arka planda indirir, doğrular ve yeni sürümle otomatik yeniden açar'
            : 'Yeni sürümü indirmek için GitHub Sürümler sayfasını açar'
        }
        data-tip-pos="bottom"
        className="lg-specular glass-chrome relative overflow-hidden rounded-2xl px-3.5 py-2 text-xs font-semibold flex items-center gap-2 cursor-pointer"
        style={{ color: 'var(--green)', borderColor: 'rgba(22, 163, 74, 0.30)' }}
      >
        <div
          className="absolute inset-y-0 left-0 pointer-events-none transition-all duration-200"
          style={{ width: `${updating ? pct : 0}%`, background: 'var(--green-bg)' }}
        />
        <span
          className="relative z-10 w-2 h-2 rounded-full shrink-0"
          style={{ background: 'var(--green)' }}
        />
        <span className="relative z-10 tabular whitespace-nowrap">{label}</span>
      </button>

      {/* GlassActionButton liquid droplet that merges into the button on click */}
      <button
        onClick={onStartUpdate}
        disabled={updating}
        aria-label="Güncellemeyi başlat"
        className="merge-droplet lg-specular glass-chrome w-9 h-9 rounded-full flex items-center justify-center cursor-pointer"
        style={{ color: 'var(--green)', borderColor: 'rgba(22, 163, 74, 0.30)' }}
      >
        <ArrowDown className="w-4 h-4" strokeWidth={2} />
      </button>
    </div>
  );
};

import React, { useEffect, useState } from 'react';
import { RefreshCw, Sparkles, X } from 'lucide-react';
import {
  applyPWAUpdateNow,
  getPWAUpdateState,
  subscribePWAUpdate,
  type PWAUpdateState,
} from '../utils/pwaUpdater';

export const PWAUpdateBanner: React.FC = () => {
  const [updateState, setUpdateState] = useState<PWAUpdateState>(() =>
    getPWAUpdateState()
  );
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    return subscribePWAUpdate((next) => {
      setUpdateState(next);
      if (next.hasUpdate) {
        setDismissed(false);
      }
    });
  }, []);

  if (!updateState.hasUpdate || dismissed) {
    return null;
  }

  return (
    <div className="fixed bottom-4 left-1/2 -translate-x-1/2 z-[60] w-[calc(100%-24px)] max-w-[406px] animate-in fade-in slide-in-from-bottom-3 duration-200">
      <div className="rounded-[14px] bg-[#071814] text-white border border-emerald-400/30 shadow-[0_18px_36px_-10px_rgba(7,24,20,0.75)] px-3.5 py-3 flex items-center justify-between gap-2.5">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-[10px] bg-emerald-400/18 border border-emerald-300/30 flex items-center justify-center shrink-0 text-emerald-300">
            <Sparkles className="w-4 h-4" />
          </div>
          <div className="min-w-0">
            <p className="font-display font-bold text-xs text-white leading-tight">
              Nova versão do Volant disponível
            </p>
            <p className="text-[10.5px] text-emerald-100/75 leading-tight mt-0.5 truncate">
              Atualize sem sair da conta nem reinstalar.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-1.5 shrink-0">
          <button
            type="button"
            disabled={updateState.updating}
            onClick={() => void applyPWAUpdateNow()}
            className="h-8 px-3 rounded-[9px] bg-[#10B981] hover:bg-[#059669] text-white font-display font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer disabled:opacity-60"
          >
            <RefreshCw
              className={`w-3.5 h-3.5 ${updateState.updating ? 'animate-spin' : ''}`}
            />
            <span>{updateState.updating ? 'Atualizando...' : 'Atualizar'}</span>
          </button>

          <button
            type="button"
            onClick={() => setDismissed(true)}
            aria-label="Fechar aviso de atualização"
            className="w-7 h-7 rounded-[8px] bg-white/10 hover:bg-white/20 text-emerald-100 flex items-center justify-center cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </div>
  );
};

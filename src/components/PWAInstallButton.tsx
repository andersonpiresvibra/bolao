import React, { useState } from 'react';
import { Download, Share, Smartphone, X, CheckCircle2 } from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';

interface PWAInstallButtonProps {
  variant?: 'header' | 'banner' | 'darkHeader';
  onInstalled?: () => void;
}

export const PWAInstallButton: React.FC<PWAInstallButtonProps> = ({
  variant = 'header',
  onInstalled,
}) => {
  const { isInstallable, isInstalled, isIOS, isInIframe, install } = usePWAInstall();
  const [showGuideModal, setShowGuideModal] = useState(false);

  // Already running as an installed standalone PWA
  if (isInstalled) {
    return null;
  }

  const handleClick = async () => {
    if (isInstallable) {
      const accepted = await install();
      if (accepted) {
        onInstalled?.();
      }
      return;
    }
    setShowGuideModal(true);
  };

  const buttonClasses =
    variant === 'darkHeader'
      ? 'h-8 px-2.5 rounded-[8px] bg-emerald-400/18 hover:bg-emerald-400/28 border border-emerald-300/30 text-emerald-50 font-display font-bold text-[11px] flex items-center gap-1.5 transition-colors cursor-pointer shrink-0'
      : variant === 'banner'
      ? 'w-full min-h-[40px] px-3 rounded-[10px] bg-[#059669] hover:bg-[#047857] text-white font-display font-bold text-xs flex items-center justify-center gap-2 transition-colors cursor-pointer'
      : 'h-9 px-2.5 rounded-[8px] flex items-center justify-center gap-1.5 transition-colors cursor-pointer bg-[#ECFDF5] hover:bg-[#D1FAE5] border border-[#A7F3D0] text-[#047857] shrink-0';

  return (
    <>
      <button
        type="button"
        onClick={handleClick}
        title="Instalar Volant na Tela de Início"
        className={buttonClasses}
      >
        <Download className="w-3.5 h-3.5 shrink-0" />
        <span className="text-xs font-bold">
          {variant === 'banner' ? 'Instalar Volant (PWA)' : 'Instalar'}
        </span>
      </button>

      {showGuideModal && (
        <div className="fixed inset-0 z-50 bg-[#071814]/65 backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="w-full max-w-[380px] bg-white rounded-[14px] shadow-2xl border border-[#DCE6E2] overflow-hidden text-xs">
            <div className="caixa-header-gradient text-white px-4 py-3.5 flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Smartphone className="w-4 h-4 text-emerald-300" />
                <h3 className="font-display font-bold text-sm text-white">
                  Instalar Volant (PWA)
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-7 h-7 rounded-[6px] bg-white/15 hover:bg-white/25 flex items-center justify-center cursor-pointer"
                aria-label="Fechar"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-4 space-y-3 text-[#28423A] leading-relaxed">
              {isInIframe && (
                <div className="p-2.5 rounded-[8px] bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                  <strong>Importante:</strong> navegadores não exibem o botão nativo de instalação dentro de uma janela embutida (preview). Abra o link direto do Volant no Chrome ou Safari do celular para instalar com 1 toque.
                </div>
              )}

              {isIOS ? (
                <div className="space-y-2">
                  <p className="font-bold text-[#071814]">
                    No iPhone / iPad (Safari):
                  </p>
                  <ol className="list-decimal pl-4 space-y-1.5 text-[11px]">
                    <li>
                      Toque no botão{' '}
                      <strong className="inline-flex items-center gap-0.5 text-[#059669]">
                        <Share className="w-3 h-3" /> Compartilhar
                      </strong>{' '}
                      na barra do Safari.
                    </li>
                    <li>
                      Role para baixo e toque em{' '}
                      <strong>Adicionar à Tela de Início</strong>.
                    </li>
                    <li>
                      Abra o Volant pelo ícone instalado para habilitar também as{' '}
                      <strong>notificações Push</strong> no iOS.
                    </li>
                  </ol>
                </div>
              ) : (
                <div className="space-y-2">
                  <p className="font-bold text-[#071814]">
                    No Android (Chrome / Edge) ou Desktop:
                  </p>
                  <ol className="list-decimal pl-4 space-y-1.5 text-[11px]">
                    <li>
                      Abra o Volant diretamente na aba principal do navegador (fora de iframe).
                    </li>
                    <li>
                      Toque no menu <strong>⋮</strong> do navegador e escolha{' '}
                      <strong>Instalar aplicativo</strong> ou{' '}
                      <strong>Adicionar à tela inicial</strong>.
                    </li>
                  </ol>
                </div>
              )}

              <div className="p-2.5 rounded-[8px] bg-[#F4F7F6] border border-[#DCE6E2] space-y-1 text-[11px]">
                <div className="flex items-center gap-1.5 font-bold text-[#059669]">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Benefícios do App Volant</span>
                </div>
                <p className="text-[#4B635C]">
                  Abertura em tela cheia sem barra do navegador, cache offline de resultados e recebimento de notificações Push em segundo plano.
                </p>
              </div>

              <button
                type="button"
                onClick={() => setShowGuideModal(false)}
                className="w-full h-10 rounded-[10px] bg-[#059669] hover:bg-[#047857] text-white font-display font-bold text-xs cursor-pointer"
              >
                Entendi
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

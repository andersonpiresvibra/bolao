import React, { useEffect, useState, useRef } from 'react';
import { SystemUser, UserRole } from '../types';
import {
  ShieldCheck,
  UserCheck,
  LogOut,
  ChevronDown,
  User,
  RefreshCw,
} from 'lucide-react';
import { ModalTopic } from './UserAreaTab';
import { PWAInstallButton } from './PWAInstallButton';
import { NotificationToggleButton } from './NotificationToggleButton';
import { VolantLogo } from './VolantLogo';
import {
  applyPWAUpdateNow,
  checkForPWAUpdates,
  getPWAUpdateState,
  subscribePWAUpdate,
  type PWAUpdateState,
} from '../utils/pwaUpdater';

interface MobileHeaderProps {
  currentUser: SystemUser;
  userRole: UserRole;
  authToken?: string | null;
  onChangeRole: (role: UserRole) => void;
  onLogout: () => void;
  onOpenUserSection?: (topic: ModalTopic) => void;
  onNotify?: (msg: string) => void;
}

export const MobileHeader: React.FC<MobileHeaderProps> = ({
  currentUser,
  userRole,
  authToken = null,
  onChangeRole,
  onLogout,
  onOpenUserSection,
  onNotify,
}) => {
  const [avatarMenuOpen, setAvatarMenuOpen] = useState<boolean>(false);
  const [pwaState, setPwaState] = useState<PWAUpdateState>(() => getPWAUpdateState());
  const menuRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    return subscribePWAUpdate(setPwaState);
  }, []);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) {
        setAvatarMenuOpen(false);
      }
    };
    if (avatarMenuOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [avatarMenuOpen]);

  const handleCheckOrApplyUpdate = async () => {
    if (pwaState.hasUpdate) {
      setAvatarMenuOpen(false);
      onNotify?.('Atualizando o Volant para a versão mais recente...');
      await applyPWAUpdateNow();
      return;
    }
    const res = await checkForPWAUpdates({ force: true });
    if (res.hasUpdate) {
      setAvatarMenuOpen(false);
      onNotify?.('Nova versão encontrada! Aplicando atualização...');
      await applyPWAUpdateNow();
    } else {
      setAvatarMenuOpen(false);
      onNotify?.('O Volant já está atualizado na versão mais recente.');
    }
  };

  const firstName =
    currentUser.name.split(' ')[0]?.toUpperCase() || currentUser.name.toUpperCase();

  const roleBadgeLabel =
    userRole === 'SUPER_ADMIN'
      ? 'ERP Master'
      : userRole === 'MANAGER'
      ? 'Promotor'
      : 'Usuário';

  const handleNavigateSection = (topic: ModalTopic) => {
    setAvatarMenuOpen(false);
    if (userRole !== 'COLLABORATOR') {
      onChangeRole('COLLABORATOR');
    }
    if (onOpenUserSection) {
      onOpenUserSection(topic);
    }
  };

  const handleSelectRoleFromMenu = (role: UserRole) => {
    setAvatarMenuOpen(false);
    onChangeRole(role);
  };

  return (
    <header className="sticky top-0 z-30">
      {/* Volant Brand Strip — Obsidian Emerald */}
      <div className="caixa-header-gradient px-4 py-2.5 relative overflow-hidden border-b border-emerald-400/15">
        <div
          aria-hidden="true"
          className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_right,rgba(16,185,129,0.22),transparent_60%)] pointer-events-none"
        />
        <div className="relative z-10 flex items-center justify-between gap-2">
          <VolantLogo variant="light" size="sm" />

          <div className="flex items-center gap-1.5 shrink-0">
            <PWAInstallButton
              variant="darkHeader"
              onInstalled={() =>
                onNotify?.('Volant instalado na Tela de Início com sucesso!')
              }
            />
            <NotificationToggleButton
              authToken={authToken}
              onNotify={onNotify}
            />
            <button
              type="button"
              onClick={onLogout}
              title="Sair"
              className="h-8 px-2.5 rounded-[8px] flex items-center justify-center gap-1 transition-colors cursor-pointer bg-white/10 hover:bg-white/18 border border-white/15 text-emerald-50"
            >
              <LogOut className="w-3.5 h-3.5 text-emerald-200" />
              <span className="text-[11px] font-bold">Sair</span>
            </button>
          </div>
        </div>
      </div>

      {/* Clean User Bar & Role Switcher */}
      <div className="bg-white/95 backdrop-blur-md border-b border-[#DCE6E2] px-4 py-2.5 text-[#071814]">
        <div className="flex items-center justify-between gap-2">
          {/* Left: Clickable Avatar + Greeting */}
          <div className="relative min-w-0" ref={menuRef}>
            <button
              type="button"
              onClick={() => setAvatarMenuOpen((prev) => !prev)}
              className="flex items-center gap-2.5 min-w-0 text-left group cursor-pointer rounded-[10px] p-1 -m-1 transition-colors hover:bg-[#ECFDF5]/70"
              title="Abrir Menu do Usuário"
            >
              <div className="w-9 h-9 bg-gradient-to-br from-[#071814] to-[#0F3D31] border border-emerald-500/30 text-emerald-50 font-display font-extrabold text-xs flex items-center justify-center shrink-0 rounded-[10px] shadow-2xs">
                {currentUser.avatarInitials || 'US'}
              </div>
              <div className="min-w-0">
                <div className="text-[10px] font-medium leading-tight flex items-center gap-1.5 text-[#4B635C]">
                  <span>Olá,</span>
                  <span className="text-[9px] px-1.5 py-0.5 rounded-[5px] font-bold bg-[#ECFDF5] text-[#047857] border border-[#A7F3D0]">
                    Menu
                  </span>
                </div>
                <div className="flex items-center gap-1 mt-0.5">
                  <span className="font-display font-extrabold text-[14px] tracking-tight truncate text-[#071814]">
                    {firstName}
                  </span>
                  <ChevronDown
                    className={`w-3.5 h-3.5 shrink-0 transition-transform text-[#4B635C] ${
                      avatarMenuOpen ? 'rotate-180' : ''
                    }`}
                  />
                </div>
              </div>
            </button>

            {/* Dropdown Menu do Usuário */}
            {avatarMenuOpen && (
              <div className="absolute left-0 mt-2 w-60 bg-white rounded-[14px] shadow-xl border border-[#DCE6E2] text-[#0F231E] z-50 overflow-hidden">
                <div className="px-3.5 py-2.5 bg-[#F4F7F6] border-b border-[#DCE6E2]">
                  <p className="text-xs font-bold text-[#071814] truncate">
                    {currentUser.name}
                  </p>
                  <p className="text-[10px] text-[#4B635C] truncate">
                    {currentUser.jobTitle || 'Usuário'}
                    {currentUser.companyName ? ` · ${currentUser.companyName}` : ''}
                  </p>
                </div>

                <div className="divide-y divide-[#EEF3F1]">
                  <button
                    type="button"
                    onClick={() => handleNavigateSection('PERFIL')}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F231E] hover:bg-[#F4F7F6] flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <User className="w-4 h-4 shrink-0 text-[#059669]" />
                    <div>
                      <span className="block font-bold">Perfil</span>
                      <span className="block text-[10px] text-[#4B635C] font-normal">
                        Dados e Pix
                      </span>
                    </div>
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRoleFromMenu('COLLABORATOR')}
                    className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      userRole === 'COLLABORATOR'
                        ? 'bg-[#ECFDF5]/70 text-[#071814]'
                        : 'text-[#0F231E] hover:bg-[#F4F7F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <User className="w-4 h-4 shrink-0 text-[#059669]" />
                      <div>
                        <span className="block font-bold">Usuário</span>
                        <span className="block text-[10px] text-[#4B635C] font-normal">
                          Jogos e bolões
                        </span>
                      </div>
                    </div>
                    {userRole === 'COLLABORATOR' && (
                      <span className="text-[9px] font-extrabold bg-[#059669] text-white px-1.5 py-0.5 rounded-[5px] shrink-0">
                        ATIVO
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRoleFromMenu('MANAGER')}
                    className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      userRole === 'MANAGER'
                        ? 'bg-[#ECFDF5] text-[#047857]'
                        : 'text-[#0F231E] hover:bg-[#F4F7F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <UserCheck className="w-4 h-4 text-[#059669] shrink-0" />
                      <div>
                        <span className="block font-bold">Promotor</span>
                        <span className="block text-[10px] text-[#4B635C] font-normal">
                          Criar bolão
                        </span>
                      </div>
                    </div>
                    {userRole === 'MANAGER' && (
                      <span className="text-[9px] font-extrabold bg-[#059669] text-white px-1.5 py-0.5 rounded-[5px] shrink-0">
                        ATIVO
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => handleSelectRoleFromMenu('SUPER_ADMIN')}
                    className={`w-full px-3.5 py-2.5 text-left text-xs font-semibold flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                      userRole === 'SUPER_ADMIN'
                        ? 'bg-[#F0F5F3] text-[#071814]'
                        : 'text-[#0F231E] hover:bg-[#F4F7F6]'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <ShieldCheck className="w-4 h-4 text-[#071814] shrink-0" />
                      <div>
                        <span className="block font-bold">ERP Admin</span>
                        <span className="block text-[10px] text-[#4B635C] font-normal">
                          Gestão Master Volant
                        </span>
                      </div>
                    </div>
                  </button>

                  <button
                    type="button"
                    disabled={pwaState.checking || pwaState.updating}
                    onClick={() => void handleCheckOrApplyUpdate()}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-semibold text-[#0F231E] hover:bg-[#ECFDF5]/70 flex items-center justify-between gap-2 transition-colors cursor-pointer disabled:opacity-60"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <RefreshCw
                        className={`w-4 h-4 text-[#059669] shrink-0 ${
                          pwaState.checking || pwaState.updating ? 'animate-spin' : ''
                        }`}
                      />
                      <div>
                        <span className="block font-bold">
                          {pwaState.updating
                            ? 'Atualizando Volant...'
                            : pwaState.checking
                            ? 'Verificando...'
                            : pwaState.hasUpdate
                            ? 'Atualizar Volant agora'
                            : 'Atualizar aplicativo'}
                        </span>
                        <span className="block text-[10px] text-[#4B635C] font-normal">
                          Sem desinstalar · v.{pwaState.currentVersion}
                        </span>
                      </div>
                    </div>
                    {pwaState.hasUpdate && (
                      <span className="text-[9px] font-extrabold bg-[#10B981] text-white px-1.5 py-0.5 rounded-[5px] shrink-0">
                        NOVO
                      </span>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setAvatarMenuOpen(false);
                      onLogout();
                    }}
                    className="w-full px-3.5 py-2.5 text-left text-xs font-bold text-[#DC2626] hover:bg-[#FEF2F2] flex items-center gap-2.5 transition-colors cursor-pointer"
                  >
                    <LogOut className="w-4 h-4 text-[#DC2626] shrink-0" />
                    <span>Sair</span>
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right: Active Workspace Indicator */}
          <span className="text-[10px] font-display font-bold uppercase tracking-wider px-2.5 py-1 rounded-[8px] bg-[#F4F7F6] border border-[#DCE6E2] text-[#28423A]">
            {roleBadgeLabel}
          </span>
        </div>
      </div>
    </header>
  );
};

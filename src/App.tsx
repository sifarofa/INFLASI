import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Download,
  FileSpreadsheet,
  GitCompareArrows,
  Loader2,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Presentation,
  RotateCcw,
  Table2,
  Trophy,
  UploadCloud,
  Users,
  X,
} from 'lucide-react';
import type { AuthSession, KabKotaCode, RegionCode } from './types/inflasi';
import { BULAN_OPTIONS, formatPeriodLabel, REGIONS } from './data/regions';
import { useInflationStore } from './hooks/useInflationStore';
import { clearStoredSession } from './utils/authSession';
import { exportAllRegionsWorkbook, exportSingleRegionWorkbook } from './utils/excelExporter';
import { LoginLandingView } from './components/LoginLandingView';
import { DashboardView } from './components/DashboardView';
import { LembarKerjaView } from './components/LembarKerjaView';
import { PusatUploadView, type PusatUploadSection } from './components/PusatUploadView';
import { RespondentRHView } from './components/RespondentRHView';
import { AngkaSementaraRankingView } from './components/AngkaSementaraRankingView';
import { RilisPaparanView } from './components/rilis/RilisPaparanView';
import { HarmonisasiMatrixView } from './components/HarmonisasiMatrixView';

type ActiveTab = 'dashboard' | 'lk' | 'update' | 'responden' | 'harmonisasi' | 'ranking' | 'rilis';

export default function App() {
  const {
    period,
    kabKotaInputs,
    nk0Meta,
    allNodes,
    history,
    respondentDatasets,
    results,
    jejerRows,
    connectionStatus,
    supabaseError,
    availablePeriods,
    availableRespondentPeriods,
    currentPeriodHasSupabaseData,
    setPeriod,
    applyMonthlyUpload,
    updateCommodityInput,
    rolloverPrevMonthNK,
    setRespondentDataset,
    updateRespondentAnnotation,
    updateRespondentPrice,
    resetRespondentPrice,
    loadRespondentDatasetsForRange,
    resetToInitialData,
  } = useInflationStore();

  const [session, setSession] = useState<AuthSession | null>(() => {
    clearStoredSession();
    return null;
  });
  const [activeTab, setActiveTab] = useState<ActiveTab>('dashboard');
  const [uploadSection, setUploadSection] = useState<PusatUploadSection>('lk');
  const [selectedRegion, setSelectedRegion] = useState<RegionCode>('6100');
  const [lastKabKota, setLastKabKota] = useState<KabKotaCode>('6107');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [actionsMenuOpen, setActionsMenuOpen] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const actionsMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!actionsMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (actionsMenuRef.current && !actionsMenuRef.current.contains(e.target as Node)) {
        setActionsMenuOpen(false);
        setConfirmResetOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setActionsMenuOpen(false);
        setConfirmResetOpen(false);
      }
    };
    document.addEventListener('mousedown', handleOutside);
    document.addEventListener('keydown', handleEsc);
    return () => {
      document.removeEventListener('mousedown', handleOutside);
      document.removeEventListener('keydown', handleEsc);
    };
  }, [actionsMenuOpen]);

  const handleLoginSuccess = (newSession: AuthSession) => {
    setSession(newSession);
    setSelectedRegion(newSession.regionCode);
    if (newSession.regionCode !== '6100') {
      setLastKabKota(newSession.regionCode as KabKotaCode);
    }
    setActiveTab('dashboard');
    setMobileMenuOpen(false);
    setActionsMenuOpen(false);
    setConfirmResetOpen(false);
  };

  const handleLogout = () => {
    clearStoredSession();
    setSession(null);
    setMobileMenuOpen(false);
    setActionsMenuOpen(false);
    setConfirmResetOpen(false);
  };

  if (!session) {
    return <LoginLandingView onLoginSuccess={handleLoginSuccess} />;
  }

  const isProvinsi = session.role === 'PROVINSI';

  const navItems: Array<{
    id: ActiveTab;
    label: string;
    icon: typeof BarChart3;
  }> = isProvinsi
    ? [
        { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
        { id: 'lk', label: 'Lembar Kerja', icon: Table2 },
        { id: 'update', label: 'Pusat Upload', icon: UploadCloud },
        { id: 'responden', label: 'RH Responden', icon: Users },
        { id: 'harmonisasi', label: 'Matriks RH', icon: GitCompareArrows },
        { id: 'ranking', label: 'Ranking INF(MoM)', icon: Trophy },
        { id: 'rilis', label: 'Rilis & Paparan', icon: Presentation },
      ]
    : [
        { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
        { id: 'lk', label: 'Lembar Kerja', icon: Table2 },
        { id: 'responden', label: 'RH Responden', icon: Users },
        { id: 'harmonisasi', label: 'Matriks RH', icon: GitCompareArrows },
        { id: 'rilis', label: 'Rilis & Paparan', icon: Presentation },
      ];

  // Enforce RBAC guard on active tab for KABKOTA role
  const safeTab: ActiveTab =
    !isProvinsi && (activeTab === 'update' || activeTab === 'ranking')
      ? 'dashboard'
      : activeTab;

  const isKabKotaScopedTab = safeTab === 'update' || safeTab === 'responden';

  // Single Source of Truth for active region across top toolbar + active view
  const effectiveRegion: RegionCode = !isProvinsi
    ? session.regionCode
    : isKabKotaScopedTab && selectedRegion === '6100'
    ? lastKabKota
    : selectedRegion;

  const effectiveKabKota: KabKotaCode =
    effectiveRegion === '6100' ? lastKabKota : (effectiveRegion as KabKotaCode);

  const handleSelectRegion = (code: RegionCode) => {
    if (!isProvinsi) return;
    setSelectedRegion(code);
    if (code !== '6100') {
      setLastKabKota(code as KabKotaCode);
    }
  };

  const handleOpenLK = (code: RegionCode) => {
    if (isProvinsi) {
      setSelectedRegion(code);
      if (code !== '6100') setLastKabKota(code as KabKotaCode);
    } else {
      setSelectedRegion(session.regionCode);
    }
    setActiveTab('lk');
    setMobileMenuOpen(false);
  };

  const handleSelectTab = (tabId: ActiveTab) => {
    if (!isProvinsi && (tabId === 'update' || tabId === 'ranking')) {
      setActiveTab('dashboard');
      setMobileMenuOpen(false);
      return;
    }
    if (isProvinsi && (tabId === 'update' || tabId === 'responden') && selectedRegion === '6100') {
      setSelectedRegion(lastKabKota);
    }
    setActiveTab(tabId);
    setMobileMenuOpen(false);
  };

  const openPusatUpload = (targetSection: PusatUploadSection) => {
    if (!isProvinsi) return;
    setUploadSection(targetSection);
    handleSelectTab('update');
  };

  const topbarRegionOptions = isKabKotaScopedTab
    ? REGIONS.filter((r) => !r.isAggregated)
    : REGIONS;

  const yearOptions = Array.from(
    new Set([
      2020, 2021, 2022, 2023, 2024, 2025, 2026, 2027, 2028, 2029, 2030,
      period.year,
      ...availablePeriods.map((p) => p.year),
    ])
  ).sort((a, b) => b - a);

  const dbTooltip =
    connectionStatus === 'connected'
      ? 'Supabase terhubung (sinkronisasi aktif)'
      : connectionStatus === 'syncing'
      ? 'Menyinkronkan data dengan Supabase...'
      : supabaseError ?? 'Mode Lokal (offline/browser)';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Desktop Persistent Left Sidebar */}
      <aside
        className={`hidden lg:flex lg:flex-col lg:sticky lg:top-0 lg:h-screen lg:shrink-0 border-r border-slate-200 bg-white transition-all duration-200 z-40 ${
          sidebarCollapsed ? 'w-16' : 'w-56'
        }`}
        aria-label="Sidebar Menu Utama"
      >
        {/* Brand + Collapse Toggle */}
        <div
          className={`h-12 border-b border-slate-200 flex items-center shrink-0 ${
            sidebarCollapsed ? 'justify-center px-2' : 'justify-between px-3.5 gap-2'
          }`}
        >
          {!sidebarCollapsed && (
            <div className="flex items-center gap-2 min-w-0">
              <span className="h-6 px-1.5 rounded bg-slate-900 text-white inline-flex items-center justify-center font-mono text-[11px] font-extrabold tracking-tight shrink-0">
                6100
              </span>
              <span className="text-xs font-extrabold tracking-tight text-slate-900 truncate">
                Inflasi Kalbar
              </span>
            </div>
          )}
          <button
            type="button"
            onClick={() => setSidebarCollapsed((v) => !v)}
            title={sidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
            aria-label={sidebarCollapsed ? 'Perluas Sidebar' : 'Ciutkan Sidebar'}
            className="rounded-md p-1.5 text-slate-500 hover:bg-slate-100 hover:text-slate-900 transition-colors shrink-0"
          >
            {sidebarCollapsed ? (
              <PanelLeftOpen className="h-4 w-4" />
            ) : (
              <PanelLeftClose className="h-4 w-4" />
            )}
          </button>
        </div>

        {/* Vertical Navigation Links */}
        <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-1" aria-label="Menu Utama">
          {navItems.map((tab) => {
            const Icon = tab.icon;
            const isActive = safeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                onClick={() => handleSelectTab(tab.id)}
                title={sidebarCollapsed ? tab.label : undefined}
                className={`w-full flex items-center rounded-lg text-xs transition-colors ${
                  sidebarCollapsed ? 'justify-center px-2 py-2.5' : 'gap-2.5 px-3 py-2'
                } ${
                  isActive
                    ? 'bg-slate-900 text-white font-bold shadow-xs'
                    : 'font-semibold text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <Icon
                  className={`h-4 w-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`}
                />
                {!sidebarCollapsed && <span className="truncate">{tab.label}</span>}
              </button>
            );
          })}
        </nav>

        {/* Bottom Session & Connection Status */}
        <div className="border-t border-slate-200 p-2.5 space-y-2 shrink-0 bg-slate-50/50">
          {!sidebarCollapsed ? (
            <>
              <div className="px-1.5 space-y-1">
                <div
                  title={dbTooltip}
                  className="inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600"
                >
                  {connectionStatus === 'syncing' ? (
                    <Loader2 className="h-3 w-3 animate-spin text-sky-600 shrink-0" />
                  ) : (
                    <span
                      className={`text-[10px] leading-none shrink-0 ${
                        connectionStatus === 'connected' ? 'text-emerald-600' : 'text-amber-600'
                      }`}
                    >
                      ●
                    </span>
                  )}
                  <span className="truncate">
                    {connectionStatus === 'connected'
                      ? 'Supabase Terhubung'
                      : connectionStatus === 'syncing'
                      ? 'Menyinkronkan...'
                      : 'Mode Lokal'}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 text-xs">
                  <span className="font-mono font-bold text-slate-900 shrink-0">
                    {session.regionCode}
                  </span>
                  <span className="font-medium text-slate-600 truncate" title={session.displayLabel}>
                    {session.displayLabel}
                  </span>
                </div>
              </div>

              <button
                type="button"
                onClick={handleLogout}
                title="Keluar Akun"
                className="w-full inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Keluar</span>
              </button>
            </>
          ) : (
            <div className="flex flex-col items-center gap-2">
              <div title={`${dbTooltip} · ${session.regionCode} ${session.displayLabel}`}>
                {connectionStatus === 'syncing' ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-sky-600" />
                ) : (
                  <span
                    className={`text-xs leading-none ${
                      connectionStatus === 'connected' ? 'text-emerald-600' : 'text-amber-600'
                    }`}
                  >
                    ●
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar Akun"
                aria-label="Keluar Akun"
                className="w-full inline-flex items-center justify-center rounded-lg border border-slate-200 bg-white p-1.5 text-slate-700 hover:bg-slate-100 hover:text-slate-900 transition-colors"
              >
                <LogOut className="h-3.5 w-3.5" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Right Content Area */}
      <div className="flex-1 min-w-0 flex flex-col">
        {/* Mobile Slim Header & Slide-Down Sidebar Drawer */}
        <header className="lg:hidden sticky top-0 z-40 border-b border-slate-200 bg-white">
          <div className="h-12 px-3 flex items-center justify-between gap-3">
            <div className="flex items-center gap-2.5 min-w-0">
              <button
                type="button"
                onClick={() => setMobileMenuOpen((v) => !v)}
                className="rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
                aria-label="Toggle menu navigasi"
              >
                {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
              </button>

              <div className="flex items-center gap-2 shrink-0">
                <span className="h-6 px-1.5 rounded bg-slate-900 text-white inline-flex items-center justify-center font-mono text-[11px] font-extrabold tracking-tight">
                  6100
                </span>
                <span className="text-xs sm:text-sm font-extrabold tracking-tight text-slate-900 whitespace-nowrap">
                  Monitoring Inflasi Kalbar
                </span>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <span className="font-mono text-xs font-bold text-slate-900">
                {session.regionCode}
              </span>
              <button
                type="button"
                onClick={handleLogout}
                title="Keluar Akun"
                className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <LogOut className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Keluar</span>
              </button>
            </div>
          </div>

          {mobileMenuOpen && (
            <div className="border-t border-slate-200 bg-white px-3 py-2 shadow-md space-y-1">
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = safeTab === tab.id;
                return (
                  <button
                    key={`mob-${tab.id}`}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`w-full flex items-center gap-2 rounded-md px-3 py-2 text-xs font-semibold transition-colors ${
                      isActive
                        ? 'bg-slate-900 text-white'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0" />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </div>
          )}
        </header>

        {/* Single Slim Global Context Toolbar (Period + Region + Aksi Dropdown) */}
        {safeTab !== 'ranking' && safeTab !== 'rilis' && (
          <div className="sticky top-12 lg:top-0 z-30 border-b border-slate-200 bg-white">
            <div className="px-3 sm:px-5 py-1.5 flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5">
                <label htmlFor="global-month" className="text-[11px] font-semibold text-slate-500">
                  Periode
                </label>
                <select
                  id="global-month"
                  value={period.month}
                  onChange={(e) => setPeriod({ ...period, month: Number(e.target.value) })}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                >
                  {BULAN_OPTIONS.map((b) => (
                    <option key={b.value} value={b.value}>
                      {b.label}
                    </option>
                  ))}
                </select>
                <select
                  id="global-year"
                  aria-label="Tahun periode"
                  value={period.year}
                  onChange={(e) => setPeriod({ ...period, year: Number(e.target.value) })}
                  className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-mono font-semibold text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                >
                  {yearOptions.map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </select>
              </div>

              {connectionStatus === 'connected' && availablePeriods.length > 0 && (
                <div className="flex items-center gap-1">
                  <span className="text-slate-300 hidden sm:inline">·</span>
                  <select
                    aria-label="Buka periode tersimpan di DB"
                    value={
                      availablePeriods.some(
                        (p) => p.year === period.year && p.month === period.month
                      )
                        ? `${period.year}-${period.month}`
                        : ''
                    }
                    onChange={(e) => {
                      const [y, m] = e.target.value.split('-').map(Number);
                      if (y && m) setPeriod({ year: y, month: m });
                    }}
                    className="h-7 rounded border border-slate-200 bg-slate-50 px-2 text-[11px] font-medium text-slate-700 focus:border-slate-900 focus:outline-none"
                  >
                    <option value="">Periode di DB ({availablePeriods.length})</option>
                    {availablePeriods.map((p) => (
                      <option key={`db-${p.year}-${p.month}`} value={`${p.year}-${p.month}`}>
                        ● {formatPeriodLabel(p)}
                      </option>
                    ))}
                  </select>
                </div>
              )}

              <span className="text-slate-300">·</span>

              {isProvinsi ? (
                <div className="flex items-center gap-1.5">
                  <label htmlFor="global-region" className="text-[11px] font-semibold text-slate-500">
                    Wilayah
                  </label>
                  <select
                    id="global-region"
                    value={effectiveRegion}
                    onChange={(e) => handleSelectRegion(e.target.value as RegionCode)}
                    className="h-7 rounded border border-slate-300 bg-white px-2 text-xs font-semibold text-slate-900 focus:border-slate-900 focus:outline-none"
                  >
                    {topbarRegionOptions.map((r) => (
                      <option key={r.code} value={r.code}>
                        {r.code} — {r.shortName}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <span className="text-xs font-semibold text-slate-700">
                  <span className="font-mono text-slate-900">{effectiveRegion}</span> ·{' '}
                  {results[effectiveRegion].regionName}
                </span>
              )}
            </div>

            {/* Right: Secondary Actions consolidated under Aksi dropdown */}
            <div className="flex items-center gap-1.5 relative" ref={actionsMenuRef}>
              <button
                type="button"
                onClick={() => {
                  setActionsMenuOpen((v) => !v);
                  setConfirmResetOpen(false);
                }}
                className="h-7 inline-flex items-center gap-1 rounded border border-slate-300 bg-white px-2.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
              >
                <Download className="h-3.5 w-3.5 text-slate-500" />
                <span>Ekspor &amp; Opsi</span>
                <ChevronDown className="h-3 w-3 text-slate-400" />
              </button>

              {actionsMenuOpen && (
                <div className="absolute right-0 top-full mt-1.5 w-64 rounded-lg border border-slate-200 bg-white py-1 shadow-lg z-40">
                  {isProvinsi ? (
                    <>
                      <button
                        type="button"
                        onClick={() => {
                          exportAllRegionsWorkbook(results, period);
                          setActionsMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5"
                      >
                        <FileSpreadsheet className="h-4 w-4 text-emerald-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900">Export Semua Wilayah (.xlsx)</p>
                          <p className="text-[11px] text-slate-500">Ringkasan + 6100 + 5 Kab/Kota</p>
                        </div>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          exportSingleRegionWorkbook(results[effectiveRegion], period);
                          setActionsMenuOpen(false);
                        }}
                        className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5 border-t border-slate-100"
                      >
                        <FileSpreadsheet className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                        <div>
                          <p className="font-semibold text-slate-900">
                            Export Wilayah {effectiveRegion} (.xlsx)
                          </p>
                          <p className="text-[11px] text-slate-500">
                            {results[effectiveRegion].regionName}
                          </p>
                        </div>
                      </button>
                      <div className="my-1 border-t border-slate-100" />
                      {!confirmResetOpen ? (
                        <button
                          type="button"
                          onClick={() => setConfirmResetOpen(true)}
                          className="w-full px-3 py-2 text-left text-xs text-rose-700 hover:bg-rose-50 flex items-center gap-2.5 font-semibold"
                        >
                          <RotateCcw className="h-3.5 w-3.5 shrink-0" />
                          <span>Reset Data ke Baseline Awal</span>
                        </button>
                      ) : (
                        <div className="px-3 py-2 bg-rose-50/70 space-y-2">
                          <p className="text-[11px] font-semibold text-rose-900">
                            Kembalikan semua unggahan &amp; edit manual ke baseline awal?
                          </p>
                          <div className="flex items-center justify-end gap-1.5">
                            <button
                              type="button"
                              onClick={() => setConfirmResetOpen(false)}
                              className="rounded border border-slate-300 bg-white px-2 py-1 text-[11px] font-medium text-slate-700"
                            >
                              Batal
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                resetToInitialData();
                                setConfirmResetOpen(false);
                                setActionsMenuOpen(false);
                              }}
                              className="rounded bg-rose-700 px-2 py-1 text-[11px] font-semibold text-white hover:bg-rose-800"
                            >
                              Ya, Reset
                            </button>
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        exportSingleRegionWorkbook(results[effectiveRegion], period);
                        setActionsMenuOpen(false);
                      }}
                      className="w-full px-3 py-2 text-left text-xs hover:bg-slate-50 flex items-start gap-2.5"
                    >
                      <FileSpreadsheet className="h-4 w-4 text-sky-700 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-semibold text-slate-900">
                          Export LK {effectiveRegion} (.xlsx)
                        </p>
                        <p className="text-[11px] text-slate-500">
                          {results[effectiveRegion].regionName}
                        </p>
                      </div>
                    </button>
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {safeTab !== 'ranking' &&
        safeTab !== 'rilis' &&
        connectionStatus === 'connected' &&
        currentPeriodHasSupabaseData === false &&
        availablePeriods.length > 0 && (
          <div className="border-b border-amber-200 bg-amber-50/80 px-3 sm:px-5 py-1.5 text-[11px] text-amber-900 flex flex-wrap items-center justify-between gap-2">
            <span>
              <span className="font-bold">●</span> Periode {formatPeriodLabel(period)} belum tersimpan di Supabase (menampilkan kerangka dasar RH=100).
            </span>
            <div className="flex flex-wrap items-center gap-1">
              {availablePeriods.slice(0, 4).map((p) => (
                <button
                  key={`jump-period-${p.year}-${p.month}`}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className="rounded border border-amber-300 bg-white px-2 py-0.5 text-[11px] font-semibold text-amber-900 hover:bg-amber-100 transition-colors"
                >
                  Buka {formatPeriodLabel(p)}
                </button>
              ))}
            </div>
          </div>
        )}

      {/* Main Viewport */}
      <main className="w-full min-w-0 flex-1 px-3 sm:px-5 py-4">
        {safeTab === 'dashboard' && (
          <DashboardView
            results={results}
            jejerRows={jejerRows}
            period={period}
            selectedRegion={effectiveRegion}
            userRole={session.role}
            allowedRegion={session.regionCode}
            onSelectRegion={handleSelectRegion}
            onNavigateToLK={handleOpenLK}
          />
        )}

        {safeTab === 'lk' && (
          <LembarKerjaView
            results={results}
            period={period}
            selectedRegion={effectiveRegion}
            userRole={session.role}
            allowedRegion={session.regionCode}
            connectionStatus={connectionStatus}
            onRolloverPrevMonth={isProvinsi ? rolloverPrevMonthNK : undefined}
            onUpdateCommodityInput={updateCommodityInput}
          />
        )}

        {safeTab === 'update' && isProvinsi && (
          <PusatUploadView
            period={period}
            selectedRegion={effectiveKabKota}
            kabKotaInputs={kabKotaInputs}
            nk0Meta={nk0Meta}
            allNodes={allNodes}
            results={results}
            history={history}
            respondentDatasets={respondentDatasets}
            userRole={session.role}
            connectionStatus={connectionStatus}
            initialSection={uploadSection}
            onSelectRegion={handleSelectRegion}
            onApplyMonthlyUpload={applyMonthlyUpload}
            onRolloverPrevMonth={rolloverPrevMonthNK}
            onSetRespondentDataset={setRespondentDataset}
            onNavigateTab={(tab, regionCode) => {
              if (regionCode) {
                handleSelectRegion(regionCode);
              }
              handleSelectTab(tab);
            }}
          />
        )}

        {safeTab === 'responden' && (
          <RespondentRHView
            period={period}
            selectedRegion={effectiveKabKota}
            datasets={respondentDatasets}
            userRole={session.role}
            allowedRegion={session.regionCode}
            onSetDataset={setRespondentDataset}
            onUpdateObservationAnnotation={updateRespondentAnnotation}
            onUpdateObservationPrice={updateRespondentPrice}
            onResetObservationPrice={resetRespondentPrice}
            availableRespondentPeriods={availableRespondentPeriods}
            onSelectPeriod={setPeriod}
            onLoadDatasetsForRange={loadRespondentDatasetsForRange}
            onOpenPusatUpload={isProvinsi ? () => openPusatUpload('responden') : undefined}
            onApplyCalculatedRhToLK={
              isProvinsi
                ? (regionCode, rhUpdates, sourceLabel) =>
                    applyMonthlyUpload({
                      regionCode,
                      period,
                      rhUpdates,
                      logs: [
                        {
                          kind: 'RESPONDEN_SYNC',
                          fileName: sourceLabel,
                          matchedCount: Object.keys(rhUpdates).length,
                          unmatchedCount: 0,
                        },
                      ],
                    })
                : undefined
            }
          />
        )}

        {safeTab === 'harmonisasi' && (
          <HarmonisasiMatrixView
            period={period}
            results={results}
            jejerRows={jejerRows}
            allNodes={allNodes}
            onNavigateToLK={isProvinsi ? handleOpenLK : undefined}
          />
        )}

        {safeTab === 'ranking' && isProvinsi && (
          <AngkaSementaraRankingView onOpenPusatUpload={() => openPusatUpload('ranking')} />
        )}

        {safeTab === 'rilis' && (
          <RilisPaparanView
            connectionStatus={connectionStatus}
            onOpenPusatUpload={isProvinsi ? () => openPusatUpload('rilis') : undefined}
          />
        )}
      </main>
      </div>
    </div>
  );
}

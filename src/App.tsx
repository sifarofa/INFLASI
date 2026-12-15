import { useEffect, useRef, useState } from 'react';
import {
  BarChart3,
  ChevronDown,
  Download,
  FileSpreadsheet,
  Loader2,
  LogOut,
  Menu,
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
import { UpdateDataView } from './components/UpdateDataView';
import { RespondentRHView } from './components/RespondentRHView';
import { AngkaSementaraRankingView } from './components/AngkaSementaraRankingView';
import { RilisPaparanView } from './components/rilis/RilisPaparanView';

type ActiveTab = 'dashboard' | 'lk' | 'update' | 'responden' | 'ranking' | 'rilis';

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
  const [selectedRegion, setSelectedRegion] = useState<RegionCode>('6100');
  const [lastKabKota, setLastKabKota] = useState<KabKotaCode>('6107');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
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
        { id: 'update', label: 'Update Data', icon: UploadCloud },
        { id: 'responden', label: 'RH Responden', icon: Users },
        { id: 'ranking', label: 'Ranking INF(MoM)', icon: Trophy },
        { id: 'rilis', label: 'Rilis & Paparan', icon: Presentation },
      ]
    : [
        { id: 'dashboard', label: 'Dashboard', icon: BarChart3 },
        { id: 'lk', label: 'Lembar Kerja', icon: Table2 },
        { id: 'responden', label: 'RH Responden', icon: Users },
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

  const topbarRegionOptions = isKabKotaScopedTab
    ? REGIONS.filter((r) => !r.isAggregated)
    : REGIONS;

  const dbTooltip =
    connectionStatus === 'connected'
      ? 'Supabase terhubung (sinkronisasi aktif)'
      : connectionStatus === 'syncing'
      ? 'Menyinkronkan data dengan Supabase...'
      : supabaseError ?? 'Mode Lokal (offline/browser)';

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col">
      {/* Compact Single-Row Top Navigation Bar (h-12) */}
      <header className="sticky top-0 z-40 h-12 border-b border-slate-200 bg-white">
        <div className="h-full px-3 sm:px-5 flex items-center justify-between gap-3">
          {/* Left: Mobile Trigger + Brand + Tab Navigation */}
          <div className="flex items-center gap-4 min-w-0 h-full">
            <button
              type="button"
              onClick={() => setMobileMenuOpen((v) => !v)}
              className="lg:hidden rounded-md p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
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

            <nav
              className="hidden lg:flex items-center gap-1 h-full ml-2"
              aria-label="Menu Utama"
            >
              {navItems.map((tab) => {
                const Icon = tab.icon;
                const isActive = safeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => handleSelectTab(tab.id)}
                    className={`relative h-full inline-flex items-center gap-1.5 px-2.5 text-xs font-semibold transition-colors whitespace-nowrap shrink-0 border-b-2 ${
                      isActive
                        ? 'border-slate-900 text-slate-900 font-bold'
                        : 'border-transparent text-slate-500 hover:text-slate-900'
                    }`}
                  >
                    <Icon className={`h-3.5 w-3.5 ${isActive ? 'text-slate-900' : 'text-slate-400'}`} />
                    <span>{tab.label}</span>
                  </button>
                );
              })}
            </nav>
          </div>

          {/* Right: DB Dot + Session Region + Logout */}
          <div className="flex items-center gap-2.5 shrink-0">
            <div
              title={dbTooltip}
              className="hidden sm:inline-flex items-center gap-1.5 text-[11px] font-medium text-slate-600 whitespace-nowrap"
            >
              {connectionStatus === 'syncing' ? (
                <Loader2 className="h-3 w-3 animate-spin text-sky-600" />
              ) : (
                <span
                  className={`text-[10px] leading-none ${
                    connectionStatus === 'connected' ? 'text-emerald-600' : 'text-amber-600'
                  }`}
                >
                  ●
                </span>
              )}
              <span>{connectionStatus === 'connected' ? 'Supabase' : connectionStatus === 'syncing' ? 'Sync...' : 'Lokal'}</span>
            </div>

            <span className="hidden sm:inline text-slate-200">|</span>

            <div className="inline-flex items-center gap-1.5 text-xs whitespace-nowrap">
              <span className="font-mono font-bold text-slate-900">{session.regionCode}</span>
              <span className="hidden md:inline font-medium text-slate-600 max-w-[140px] truncate">
                {session.displayLabel}
              </span>
            </div>

            <button
              type="button"
              onClick={handleLogout}
              title="Keluar Akun"
              className="inline-flex items-center gap-1 rounded-md border border-slate-200 bg-white px-2.5 py-1 text-xs font-semibold text-slate-700 hover:bg-slate-50 hover:text-slate-900 transition-colors whitespace-nowrap"
            >
              <LogOut className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Keluar</span>
            </button>
          </div>
        </div>

        {/* Mobile Dropdown Nav */}
        {mobileMenuOpen && (
          <div className="lg:hidden border-b border-slate-200 bg-white px-3 py-2 shadow-md space-y-1">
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
        <div className="border-b border-slate-200 bg-white">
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
                <input
                  aria-label="Tahun periode"
                  type="number"
                  min={2020}
                  max={2035}
                  value={period.year}
                  onChange={(e) =>
                    setPeriod({ ...period, year: Number(e.target.value) || period.year })
                  }
                  className="h-7 w-16 rounded border border-slate-300 bg-white px-2 text-xs font-mono font-semibold text-slate-900 tabular-nums focus:border-slate-900 focus:outline-none"
                />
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
      <main className="w-full flex-1 px-3 sm:px-5 py-4">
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
          <UpdateDataView
            period={period}
            selectedRegion={effectiveKabKota}
            kabKotaInputs={kabKotaInputs}
            nk0Meta={nk0Meta}
            allNodes={allNodes}
            results={results}
            history={history}
            userRole={session.role}
            connectionStatus={connectionStatus}
            onSelectRegion={handleSelectRegion}
            onApplyMonthlyUpload={applyMonthlyUpload}
            onRolloverPrevMonth={rolloverPrevMonthNK}
            onNavigateToLK={handleOpenLK}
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

        {safeTab === 'ranking' && isProvinsi && <AngkaSementaraRankingView />}

        {safeTab === 'rilis' && <RilisPaparanView connectionStatus={connectionStatus} />}
      </main>
    </div>
  );
}

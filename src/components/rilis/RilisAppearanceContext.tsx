import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import {
  type CustomKelompokColor,
  type ExportAppearanceOptions,
  getContrastTextColor,
  KELOMPOK_HIGHLIGHT_LIST,
  type RilisColumnFitMode,
} from '../../utils/rilisExcelAndChartExport';

export type UiFontId =
  | 'plus_jakarta'
  | 'dm_sans'
  | 'manrope'
  | 'poppins'
  | 'ibm_plex'
  | 'arial_segoe'
  | 'calibri_carlito'
  | 'lora';

export type NumFontId = 'jetbrains_mono' | 'ibm_plex_mono' | 'follow_ui' | 'plus_jakarta';

export interface FontOption {
  id: string;
  label: string;
  css: string;
}

export const UI_FONT_OPTIONS: FontOption[] = [
  {
    id: 'plus_jakarta',
    label: 'Plus Jakarta Sans (Default)',
    css: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'dm_sans',
    label: 'DM Sans',
    css: '"DM Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'manrope',
    label: 'Manrope',
    css: '"Manrope", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'poppins',
    label: 'Poppins',
    css: '"Poppins", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'ibm_plex',
    label: 'IBM Plex Sans',
    css: '"IBM Plex Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
  {
    id: 'arial_segoe',
    label: 'Segoe UI / Arial',
    css: '"Segoe UI", Arial, Helvetica, sans-serif',
  },
  {
    id: 'calibri_carlito',
    label: 'Calibri / Office Sans',
    css: 'Calibri, "Segoe UI", Arial, sans-serif',
  },
  {
    id: 'lora',
    label: 'Lora (Serif Editorial)',
    css: '"Lora", Georgia, serif',
  },
];

export const NUM_FONT_OPTIONS: FontOption[] = [
  {
    id: 'jetbrains_mono',
    label: 'JetBrains Mono (Default)',
    css: '"JetBrains Mono", ui-monospace, SFMono-Regular, monospace',
  },
  {
    id: 'ibm_plex_mono',
    label: 'IBM Plex Mono',
    css: '"IBM Plex Mono", ui-monospace, SFMono-Regular, monospace',
  },
  {
    id: 'follow_ui',
    label: 'Ikuti Font Utama (Slide/Excel)',
    css: '',
  },
  {
    id: 'plus_jakarta',
    label: 'Plus Jakarta Sans (Tabular)',
    css: '"Plus Jakarta Sans", -apple-system, BlinkMacSystemFont, sans-serif',
  },
];

export interface RilisAppearanceConfig {
  uiFontId: UiFontId;
  numFontId: NumFontId;
  headingSizePx: number;
  bodySizePx: number;
  smallSizePx: number;
  columnFitMode: RilisColumnFitMode;
  kelompokColors: Record<string, CustomKelompokColor>;
}

export function buildDefaultKelompokColors(): Record<string, CustomKelompokColor> {
  const map: Record<string, CustomKelompokColor> = {};
  KELOMPOK_HIGHLIGHT_LIST.forEach((k) => {
    map[k.kode] = { bgColor: k.bgColor, accentColor: k.accentColor };
  });
  return map;
}

export const DEFAULT_RILIS_APPEARANCE: RilisAppearanceConfig = {
  uiFontId: 'plus_jakarta',
  numFontId: 'jetbrains_mono',
  headingSizePx: 14,
  bodySizePx: 12,
  smallSizePx: 11,
  columnFitMode: 'auto',
  kelompokColors: buildDefaultKelompokColors(),
};

const STORAGE_KEY = 'rilis_appearance_v1';

function loadSavedAppearance(): RilisAppearanceConfig {
  if (typeof window === 'undefined') return DEFAULT_RILIS_APPEARANCE;
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return DEFAULT_RILIS_APPEARANCE;
    const parsed = JSON.parse(raw) as Partial<RilisAppearanceConfig>;
    return {
      uiFontId: parsed.uiFontId ?? DEFAULT_RILIS_APPEARANCE.uiFontId,
      numFontId: parsed.numFontId ?? DEFAULT_RILIS_APPEARANCE.numFontId,
      headingSizePx: Number(parsed.headingSizePx) || DEFAULT_RILIS_APPEARANCE.headingSizePx,
      bodySizePx: Number(parsed.bodySizePx) || DEFAULT_RILIS_APPEARANCE.bodySizePx,
      smallSizePx: Number(parsed.smallSizePx) || DEFAULT_RILIS_APPEARANCE.smallSizePx,
      columnFitMode: parsed.columnFitMode ?? DEFAULT_RILIS_APPEARANCE.columnFitMode,
      kelompokColors: {
        ...buildDefaultKelompokColors(),
        ...(parsed.kelompokColors ?? {}),
      },
    };
  } catch {
    return DEFAULT_RILIS_APPEARANCE;
  }
}

export type CustomizerTab = 'font' | 'highlight';

interface RilisAppearanceContextValue {
  config: RilisAppearanceConfig;
  uiFontCss: string;
  numFontCss: string;
  exportAppearance: ExportAppearanceOptions;
  updateConfig: (partial: Partial<RilisAppearanceConfig>) => void;
  updateKelompokColor: (kode: string, next: Partial<CustomKelompokColor>) => void;
  applyHighlightPreset: (preset: 'pastel' | 'vivid' | 'minimal') => void;
  resetAll: () => void;
  isCustomizerOpen: boolean;
  customizerTab: CustomizerTab;
  openCustomizer: (tab?: CustomizerTab) => void;
  closeCustomizer: () => void;
}

const RilisAppearanceContext = createContext<RilisAppearanceContextValue | null>(null);

export const RilisAppearanceProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [config, setConfig] = useState<RilisAppearanceConfig>(loadSavedAppearance);
  const [isCustomizerOpen, setIsCustomizerOpen] = useState(false);
  const [customizerTab, setCustomizerTab] = useState<CustomizerTab>('font');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(config));
    } catch {
      // Ignore storage quota errors
    }
  }, [config]);

  const uiFontCss = useMemo(
    () =>
      UI_FONT_OPTIONS.find((f) => f.id === config.uiFontId)?.css ??
      UI_FONT_OPTIONS[0].css,
    [config.uiFontId]
  );

  const numFontCss = useMemo(() => {
    if (config.numFontId === 'follow_ui') return uiFontCss;
    return (
      NUM_FONT_OPTIONS.find((f) => f.id === config.numFontId)?.css ??
      NUM_FONT_OPTIONS[0].css
    );
  }, [config.numFontId, uiFontCss]);

  const exportAppearance: ExportAppearanceOptions = useMemo(
    () => ({
      uiFont: uiFontCss,
      monoFont: numFontCss,
      titleFontSize: config.headingSizePx,
      bodyFontSize: config.bodySizePx,
      smallFontSize: config.smallSizePx,
      columnFitMode: config.columnFitMode,
      customHighlights: config.kelompokColors,
    }),
    [uiFontCss, numFontCss, config]
  );

  const updateConfig = useCallback((partial: Partial<RilisAppearanceConfig>) => {
    setConfig((prev) => ({ ...prev, ...partial }));
  }, []);

  const updateKelompokColor = useCallback((kode: string, next: Partial<CustomKelompokColor>) => {
    setConfig((prev) => ({
      ...prev,
      kelompokColors: {
        ...prev.kelompokColors,
        [kode]: {
          ...(prev.kelompokColors[kode] ?? { bgColor: '#f1f5f9', accentColor: '#64748b' }),
          ...next,
        },
      },
    }));
  }, []);

  const applyHighlightPreset = useCallback((preset: 'pastel' | 'vivid' | 'minimal') => {
    if (preset === 'pastel') {
      setConfig((prev) => ({ ...prev, kelompokColors: buildDefaultKelompokColors() }));
      return;
    }
    if (preset === 'vivid') {
      const vivid: Record<string, CustomKelompokColor> = {
        '01': { bgColor: '#fde68a', accentColor: '#b45309' },
        '02': { bgColor: '#fbcfe8', accentColor: '#be185d' },
        '03': { bgColor: '#bae6fd', accentColor: '#0369a1' },
        '04': { bgColor: '#99f6e4', accentColor: '#0f766e' },
        '05': { bgColor: '#bbf7d0', accentColor: '#15803d' },
        '06': { bgColor: '#c7d2fe', accentColor: '#4338ca' },
        '07': { bgColor: '#a5f3fc', accentColor: '#0e7490' },
        '08': { bgColor: '#e9d5ff', accentColor: '#7e22ce' },
        '09': { bgColor: '#fecdd3', accentColor: '#be123c' },
        '10': { bgColor: '#d9f99d', accentColor: '#4d7c0f' },
        '11': { bgColor: '#f5d0fe', accentColor: '#a21caf' },
      };
      setConfig((prev) => ({ ...prev, kelompokColors: vivid }));
      return;
    }
    // minimal slate/neutral accent
    const minimal: Record<string, CustomKelompokColor> = {};
    KELOMPOK_HIGHLIGHT_LIST.forEach((k) => {
      minimal[k.kode] = { bgColor: '#f8fafc', accentColor: k.accentColor };
    });
    setConfig((prev) => ({ ...prev, kelompokColors: minimal }));
  }, []);

  const resetAll = useCallback(() => {
    setConfig(DEFAULT_RILIS_APPEARANCE);
  }, []);

  const openCustomizer = useCallback((tab: CustomizerTab = 'font') => {
    setCustomizerTab(tab);
    setIsCustomizerOpen(true);
  }, []);

  const closeCustomizer = useCallback(() => {
    setIsCustomizerOpen(false);
  }, []);

  const value = useMemo(
    () => ({
      config,
      uiFontCss,
      numFontCss,
      exportAppearance,
      updateConfig,
      updateKelompokColor,
      applyHighlightPreset,
      resetAll,
      isCustomizerOpen,
      customizerTab,
      openCustomizer,
      closeCustomizer,
    }),
    [
      config,
      uiFontCss,
      numFontCss,
      exportAppearance,
      updateConfig,
      updateKelompokColor,
      applyHighlightPreset,
      resetAll,
      isCustomizerOpen,
      customizerTab,
      openCustomizer,
      closeCustomizer,
    ]
  );

  return (
    <RilisAppearanceContext.Provider value={value}>{children}</RilisAppearanceContext.Provider>
  );
};

export function useRilisAppearance(): RilisAppearanceContextValue {
  const ctx = useContext(RilisAppearanceContext);
  if (!ctx) {
    const def = DEFAULT_RILIS_APPEARANCE;
    const uiFontCss = UI_FONT_OPTIONS[0].css;
    const numFontCss = NUM_FONT_OPTIONS[0].css;
    return {
      config: def,
      uiFontCss,
      numFontCss,
      exportAppearance: {
        uiFont: uiFontCss,
        monoFont: numFontCss,
        titleFontSize: def.headingSizePx,
        bodyFontSize: def.bodySizePx,
        smallFontSize: def.smallSizePx,
        columnFitMode: def.columnFitMode,
        customHighlights: def.kelompokColors,
      },
      updateConfig: () => {},
      updateKelompokColor: () => {},
      applyHighlightPreset: () => {},
      resetAll: () => {},
      isCustomizerOpen: false,
      customizerTab: 'font',
      openCustomizer: () => {},
      closeCustomizer: () => {},
    };
  }
  return ctx;
}

export function applyAppearanceVarsToElement(
  el: HTMLElement | null,
  config: RilisAppearanceConfig,
  uiFontCss: string,
  numFontCss: string
): void {
  if (!el) return;
  el.style.setProperty('--rilis-font-ui', uiFontCss);
  el.style.setProperty('--rilis-font-num', numFontCss);
  el.style.setProperty('--rilis-fs-heading', `${config.headingSizePx}px`);
  el.style.setProperty('--rilis-fs-body', `${config.bodySizePx}px`);
  el.style.setProperty('--rilis-fs-small', `${config.smallSizePx}px`);

  KELOMPOK_HIGHLIGHT_LIST.forEach((k) => {
    const c = config.kelompokColors[k.kode] ?? {
      bgColor: k.bgColor,
      accentColor: k.accentColor,
    };
    el.style.setProperty(`--rilis-hl-bg-${k.kode}`, c.bgColor);
    el.style.setProperty(`--rilis-hl-acc-${k.kode}`, c.accentColor);
    el.style.setProperty(`--rilis-hl-txt-${k.kode}`, getContrastTextColor(c.bgColor));
  });
}

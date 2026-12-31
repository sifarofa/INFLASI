export interface BrsInfografisAssets {
  kalbarMap: HTMLImageElement | null;
  bpsLogoMark: HTMLImageElement | null;
  moneyIllus: HTMLImageElement | null;
  rpTruck: HTMLImageElement | null;
  skyline: HTMLImageElement | null;
  qrCode: HTMLImageElement | null;
}

const ASSET_URLS: Record<keyof BrsInfografisAssets, string> = {
  kalbarMap: '/assets/infografis/kalbar_map.png',
  bpsLogoMark: '/assets/infografis/bps_logo_mark.png',
  moneyIllus: '/assets/infografis/money_illus.png',
  rpTruck: '/assets/infografis/rp_truck.png',
  skyline: '/assets/infografis/skyline.png',
  qrCode: '/assets/infografis/qr_bps_kalbar.png',
};

let cachedAssetsPromise: Promise<BrsInfografisAssets> | null = null;

function loadImage(url: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

export function loadBrsInfografisAssets(): Promise<BrsInfografisAssets> {
  if (cachedAssetsPromise) return cachedAssetsPromise;
  cachedAssetsPromise = Promise.all([
    loadImage(ASSET_URLS.kalbarMap),
    loadImage(ASSET_URLS.bpsLogoMark),
    loadImage(ASSET_URLS.moneyIllus),
    loadImage(ASSET_URLS.rpTruck),
    loadImage(ASSET_URLS.skyline),
    loadImage(ASSET_URLS.qrCode),
  ]).then(([kalbarMap, bpsLogoMark, moneyIllus, rpTruck, skyline, qrCode]) => ({
    kalbarMap,
    bpsLogoMark,
    moneyIllus,
    rpTruck,
    skyline,
    qrCode,
  }));
  return cachedAssetsPromise;
}

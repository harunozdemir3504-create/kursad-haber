/**
 * İstanbul hava durumu ve Dolar/Euro kurlarını otomatik çeker (15 dk önbellekli),
 * Admin panelinden manuel değer girilmişse veya otomatik mod kapatılmışsa manuel değerleri uygular.
 */
let marketCache = {
  fetchedAt: 0,
  usd: '35,42',
  eur: '38,15',
  usdDir: '',
  eurDir: '',
  weather: '11° · Parçalı Bulutlu'
};

const TTL_MS = 15 * 60 * 1000;

const WMO_TR = {
  0: 'Açık',
  1: 'Çoğunlukla Açık',
  2: 'Parçalı Bulutlu',
  3: 'Kapalı',
  45: 'Sisli',
  48: 'Puslu',
  51: 'Hafif Çisenti',
  53: 'Çisenti',
  55: 'Yoğun Çisenti',
  61: 'Hafif Yağmurlu',
  63: 'Yağmurlu',
  65: 'Kuvvetli Sağanak',
  71: 'Hafif Karlı',
  73: 'Kar Yağışlı',
  75: 'Yoğun Karlı',
  80: 'Sağanak Yağışlı',
  81: 'Kuvvetli Sağanak',
  82: 'Şiddetli Sağanak',
  95: 'Gök Gürültülü Sağanak'
};

function fmtRate(num) {
  if (!Number.isFinite(num) || num <= 0) return null;
  return num.toFixed(2).replace('.', ',');
}

async function refreshExternalData(force = false) {
  const now = Date.now();
  if (!force && now - marketCache.fetchedAt < TTL_MS) {
    return marketCache;
  }

  // 1) Döviz kurları (USD/TRY & EUR/TRY)
  try {
    const fxRes = await fetch('https://open.er-api.com/v6/latest/USD', {
      signal: AbortSignal.timeout(4500)
    });
    if (fxRes.ok) {
      const fxData = await fxRes.json();
      const tryPerUsd = Number(fxData?.rates?.TRY);
      const eurPerUsd = Number(fxData?.rates?.EUR);
      if (tryPerUsd > 0) {
        const prevUsd = parseFloat(String(marketCache.usd).replace(',', '.'));
        const nextUsd = fmtRate(tryPerUsd);
        if (nextUsd) {
          if (Number.isFinite(prevUsd) && Math.abs(tryPerUsd - prevUsd) > 0.005) {
            marketCache.usdDir = tryPerUsd > prevUsd ? 'up' : 'down';
          }
          marketCache.usd = nextUsd;
        }
        if (eurPerUsd > 0) {
          const tryPerEur = tryPerUsd / eurPerUsd;
          const prevEur = parseFloat(String(marketCache.eur).replace(',', '.'));
          const nextEur = fmtRate(tryPerEur);
          if (nextEur) {
            if (Number.isFinite(prevEur) && Math.abs(tryPerEur - prevEur) > 0.005) {
              marketCache.eurDir = tryPerEur > prevEur ? 'up' : 'down';
            }
            marketCache.eur = nextEur;
          }
        }
      }
    }
  } catch (_) {
    // Çevrimdışıysa son önbellek değerini koru
  }

  // 2) İstanbul Hava Durumu (Open-Meteo - API anahtarı gerektirmez)
  try {
    const wxRes = await fetch(
      'https://api.open-meteo.com/v1/forecast?latitude=41.0082&longitude=28.9784&current_weather=true',
      { signal: AbortSignal.timeout(4500) }
    );
    if (wxRes.ok) {
      const wxData = await wxRes.json();
      const cw = wxData?.current_weather;
      if (cw && cw.temperature !== undefined) {
        const temp = Math.round(Number(cw.temperature));
        const desc = WMO_TR[cw.weathercode] || 'Bulutlu';
        marketCache.weather = `${temp}° · ${desc}`;
      }
    }
  } catch (_) {
    // Çevrimdışıysa son önbellek değerini koru
  }

  marketCache.fetchedAt = now;
  return marketCache;
}

async function getUtilBarData(settings, forceRefresh = false) {
  const fxAuto = settings?.fx_auto !== false;
  const wxAuto = settings?.wx_auto !== false;

  if (fxAuto || wxAuto || forceRefresh) {
    await refreshExternalData(forceRefresh);
  }

  const usdManual = String(settings?.fx_usd_manual || '').trim();
  const eurManual = String(settings?.fx_eur_manual || '').trim();
  const wxManual = String(settings?.wx_manual || '').trim();
  const wxCity = String(settings?.wx_city || 'İstanbul').trim() || 'İstanbul';

  return {
    city: wxCity,
    usd: fxAuto ? marketCache.usd : (usdManual || marketCache.usd),
    eur: fxAuto ? marketCache.eur : (eurManual || marketCache.eur),
    usdDir: fxAuto ? marketCache.usdDir : '',
    eurDir: fxAuto ? marketCache.eurDir : '',
    weather: wxAuto ? marketCache.weather : (wxManual || marketCache.weather),
    fxAuto,
    wxAuto,
    autoSnapshot: {
      usd: marketCache.usd,
      eur: marketCache.eur,
      weather: marketCache.weather
    }
  };
}

module.exports = {
  getUtilBarData
};

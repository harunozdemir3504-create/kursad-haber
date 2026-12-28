const { parseYouTubeInput, buildLiveChatUrl } = require('../utils/youtube');

/**
 * YouTube Data API v3 üzerinden aktif canlı yayının anlık izleyici sayısını
 * (liveStreamingDetails.concurrentViewers) kota dostu biçimde 30 saniyede bir önbelleğe alır.
 */
let viewerCache = {
  keyHash: '',
  targetKey: '',
  fetchedAt: 0,
  concurrentViewers: null,
  activeVideoId: '',
  streamTitle: '',
  isLiveOnYouTube: false,
  apiConfigured: false,
  statusMessage: ''
};

// Kanal ID kullanıldığında aktif videoId araması 100 birim harcadığı için 5 dakikada bir önbelleklenir
let channelVideoCache = {
  channelId: '',
  videoId: '',
  fetchedAt: 0
};

const CACHE_TTL_MS = 30 * 1000; // 30 saniye
const CHANNEL_SEARCH_TTL_MS = 5 * 60 * 1000; // 5 dakika

async function resolveChannelLiveVideoId(channelId, apiKey) {
  const now = Date.now();
  if (
    channelVideoCache.channelId === channelId &&
    now - channelVideoCache.fetchedAt < CHANNEL_SEARCH_TTL_MS
  ) {
    return channelVideoCache.videoId;
  }

  const searchUrl =
    `https://www.googleapis.com/youtube/v3/search?part=id&channelId=${encodeURIComponent(channelId)}` +
    `&eventType=live&type=video&maxResults=1&key=${encodeURIComponent(apiKey)}`;

  const res = await fetch(searchUrl, { signal: AbortSignal.timeout(6000) });
  if (!res.ok) {
    const errBody = await res.json().catch(() => ({}));
    const reason = errBody?.error?.message || `HTTP ${res.status}`;
    throw new Error(reason);
  }
  const data = await res.json();
  const vid = data?.items?.[0]?.id?.videoId || '';
  channelVideoCache = {
    channelId,
    videoId: vid,
    fetchedAt: now
  };
  return vid;
}

async function getLiveStreamStatus(liveSettings, hostname = 'localhost', forceRefresh = false) {
  const isEnabled = Boolean(liveSettings?.on);
  const rawUrl = String(liveSettings?.url || '').trim();
  const apiKey = String(liveSettings?.youtube_api_key || '').trim();
  const parsed = parseYouTubeInput(rawUrl);

  const baseResponse = {
    on: isEnabled,
    title: liveSettings?.title || 'CANLI YAYIN',
    note: liveSettings?.note || '',
    offline: liveSettings?.offline || 'Şu anda canlı yayın yok.',
    banner: liveSettings?.banner !== false,
    lower_third: liveSettings?.lower_third !== false,
    chat_on: Boolean(liveSettings?.chat_on),
    rawUrl,
    parsedType: parsed.type,
    embedUrl: isEnabled ? parsed.embedUrl : '',
    videoId: parsed.videoId,
    channelId: parsed.channelId,
    chatUrl: '',
    apiConfigured: Boolean(apiKey),
    concurrentViewers: null,
    formattedViewers: '',
    isLiveOnYouTube: false,
    statusMessage: '',
    updatedAt: new Date().toISOString()
  };

  if (!isEnabled) {
    baseResponse.statusMessage = 'Canlı yayın panelden kapalı durumda.';
    return baseResponse;
  }

  if (!rawUrl || !parsed.embedUrl) {
    baseResponse.statusMessage = 'Henüz YouTube yayın linki veya Kanal ID girilmedi.';
    return baseResponse;
  }

  if (!apiKey) {
    if (parsed.videoId && baseResponse.chat_on) {
      baseResponse.chatUrl = buildLiveChatUrl(parsed.videoId, hostname);
    }
    baseResponse.statusMessage = 'Anlık izleyici sayacı için YouTube Data API v3 anahtarı girilmedi (yayın oynatıcısı aktif).';
    return baseResponse;
  }

  const now = Date.now();
  const targetKey = `${parsed.type}:${parsed.videoId || parsed.channelId || rawUrl}`;
  const keyHash = apiKey.slice(0, 6) + ':' + apiKey.length;

  if (
    !forceRefresh &&
    viewerCache.keyHash === keyHash &&
    viewerCache.targetKey === targetKey &&
    now - viewerCache.fetchedAt < CACHE_TTL_MS
  ) {
    const resolvedVid = viewerCache.activeVideoId || parsed.videoId;
    return {
      ...baseResponse,
      videoId: resolvedVid,
      chatUrl: baseResponse.chat_on && resolvedVid ? buildLiveChatUrl(resolvedVid, hostname) : '',
      concurrentViewers: viewerCache.concurrentViewers,
      formattedViewers:
        viewerCache.concurrentViewers !== null
          ? new Intl.NumberFormat('tr-TR').format(viewerCache.concurrentViewers)
          : '',
      isLiveOnYouTube: viewerCache.isLiveOnYouTube,
      statusMessage: viewerCache.statusMessage
    };
  }

  try {
    let targetVideoId = parsed.videoId;
    if (!targetVideoId && parsed.type === 'channel' && parsed.channelId) {
      targetVideoId = await resolveChannelLiveVideoId(parsed.channelId, apiKey);
    }

    if (!targetVideoId) {
      viewerCache = {
        keyHash,
        targetKey,
        fetchedAt: now,
        concurrentViewers: null,
        activeVideoId: '',
        streamTitle: '',
        isLiveOnYouTube: false,
        apiConfigured: true,
        statusMessage:
          parsed.type === 'channel'
            ? 'Kanal üzerinde şu an aktif bir YouTube canlı yayını tespit edilmedi.'
            : 'İzleyici sayısı yalnızca geçerli bir YouTube Video veya Kanal ID için okunabilir.'
      };
    } else {
      const videoApiUrl =
        `https://www.googleapis.com/youtube/v3/videos?part=liveStreamingDetails,snippet` +
        `&id=${encodeURIComponent(targetVideoId)}&key=${encodeURIComponent(apiKey)}`;

      const res = await fetch(videoApiUrl, { signal: AbortSignal.timeout(6000) });
      if (!res.ok) {
        const errBody = await res.json().catch(() => ({}));
        const reason = errBody?.error?.message || `HTTP ${res.status}`;
        throw new Error(reason);
      }

      const data = await res.json();
      const item = data?.items?.[0];
      const liveDetails = item?.liveStreamingDetails;
      const rawViewers = liveDetails?.concurrentViewers;
      const viewers = rawViewers !== undefined && rawViewers !== null ? Number(rawViewers) : null;
      const isLiveNow = item?.snippet?.liveBroadcastContent === 'live' || viewers !== null;

      viewerCache = {
        keyHash,
        targetKey,
        fetchedAt: now,
        concurrentViewers: Number.isFinite(viewers) ? viewers : null,
        activeVideoId: targetVideoId,
        streamTitle: item?.snippet?.title || '',
        isLiveOnYouTube: isLiveNow,
        apiConfigured: true,
        statusMessage:
          viewers !== null
            ? 'Canlı izleyici sayısı YouTube API üzerinden güncellendi.'
            : item
            ? 'Video bulundu ancak şu anda aktif canlı yayın izleyici verisi dönmüyor.'
            : 'Belirtilen YouTube yayını bulunamadı veya gizli.'
      };
    }
  } catch (err) {
    viewerCache = {
      keyHash,
      targetKey,
      fetchedAt: now,
      concurrentViewers: null,
      activeVideoId: parsed.videoId || '',
      streamTitle: '',
      isLiveOnYouTube: false,
      apiConfigured: true,
      statusMessage: `YouTube API uyarısı: ${err.message || 'Bağlantı kurulamadı'}`
    };
  }

  const resolvedVid = viewerCache.activeVideoId || parsed.videoId;
  return {
    ...baseResponse,
    videoId: resolvedVid,
    chatUrl: baseResponse.chat_on && resolvedVid ? buildLiveChatUrl(resolvedVid, hostname) : '',
    concurrentViewers: viewerCache.concurrentViewers,
    formattedViewers:
      viewerCache.concurrentViewers !== null
        ? new Intl.NumberFormat('tr-TR').format(viewerCache.concurrentViewers)
        : '',
    isLiveOnYouTube: viewerCache.isLiveOnYouTube,
    statusMessage: viewerCache.statusMessage
  };
}

function invalidateLiveCache() {
  viewerCache.fetchedAt = 0;
  channelVideoCache.fetchedAt = 0;
}

module.exports = {
  getLiveStreamStatus,
  invalidateLiveCache
};

/**
 *Kullanıcının girdiği herhangi bir YouTube linkini, iframe kodunu veya Kanal ID'sini
 * temiz bir embed URL'sine, videoId'ye veya channelId'ye dönüştürür.
 */
function parseYouTubeInput(rawInput) {
  let input = String(rawInput || '').trim();
  if (!input) {
    return { type: 'none', videoId: '', channelId: '', embedUrl: '', raw: '' };
  }

  // Kullanıcı tam <iframe> kodu yapıştırdıysa src değerini ayıkla
  const iframeMatch = input.match(/src=["']([^"']+)["']/i);
  if (iframeMatch && iframeMatch[1]) {
    input = iframeMatch[1].trim();
  }

  // 1) Doğrudan Kanal ID (UC ile başlayan 24 karakter)
  if (/^UC[A-Za-z0-9_-]{22}$/.test(input)) {
    return {
      type: 'channel',
      videoId: '',
      channelId: input,
      embedUrl: `https://www.youtube.com/embed/live_stream?channel=${input}&autoplay=1&rel=0`,
      raw: rawInput
    };
  }

  // 2) Doğrudan 11 karakterlik Video ID
  if (/^[A-Za-z0-9_-]{11}$/.test(input)) {
    return {
      type: 'video',
      videoId: input,
      channelId: '',
      embedUrl: `https://www.youtube.com/embed/${input}?autoplay=1&rel=0`,
      raw: rawInput
    };
  }

  // URL olarak ayrıştırmayı dene (protokol eksikse https:// ekle)
  let urlStr = input;
  if (!/^https?:\/\//i.test(urlStr) && /^(www\.|m\.|youtube\.com|youtu\.be)/i.test(urlStr)) {
    urlStr = 'https://' + urlStr;
  }

  try {
    const u = new URL(urlStr);
    const host = u.hostname.replace(/^(www\.|m\.)/i, '').toLowerCase();

    if (host === 'youtu.be') {
      const vid = u.pathname.split('/').filter(Boolean)[0] || '';
      if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
        return {
          type: 'video',
          videoId: vid,
          channelId: '',
          embedUrl: `https://www.youtube.com/embed/${vid}?autoplay=1&rel=0`,
          raw: rawInput
        };
      }
    }

    if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
      const parts = u.pathname.split('/').filter(Boolean);

      // /embed/live_stream?channel=UC...
      if (parts[0] === 'embed' && parts[1] === 'live_stream') {
        const ch = u.searchParams.get('channel') || '';
        if (/^UC[A-Za-z0-9_-]{22}$/.test(ch)) {
          return {
            type: 'channel',
            videoId: '',
            channelId: ch,
            embedUrl: `https://www.youtube.com/embed/live_stream?channel=${ch}&autoplay=1&rel=0`,
            raw: rawInput
          };
        }
      }

      // /channel/UC... veya /channel/UC.../live
      if (parts[0] === 'channel' && parts[1] && /^UC[A-Za-z0-9_-]{22}$/.test(parts[1])) {
        const ch = parts[1];
        return {
          type: 'channel',
          videoId: '',
          channelId: ch,
          embedUrl: `https://www.youtube.com/embed/live_stream?channel=${ch}&autoplay=1&rel=0`,
          raw: rawInput
        };
      }

      // /watch?v=VIDEO_ID veya /live_chat?v=VIDEO_ID
      const vParam = u.searchParams.get('v');
      if (vParam && /^[A-Za-z0-9_-]{11}$/.test(vParam)) {
        return {
          type: 'video',
          videoId: vParam,
          channelId: '',
          embedUrl: `https://www.youtube.com/embed/${vParam}?autoplay=1&rel=0`,
          raw: rawInput
        };
      }

      // /live/VIDEO_ID, /embed/VIDEO_ID, /shorts/VIDEO_ID, /v/VIDEO_ID
      if (['live', 'embed', 'shorts', 'v'].includes(parts[0]) && parts[1]) {
        const vid = parts[1];
        if (/^[A-Za-z0-9_-]{11}$/.test(vid)) {
          return {
            type: 'video',
            videoId: vid,
            channelId: '',
            embedUrl: `https://www.youtube.com/embed/${vid}?autoplay=1&rel=0`,
            raw: rawInput
          };
        }
      }
    }
  } catch (_) {
    // Geçersiz URL ise regex fallback uygula
  }

  // Regex fallback: metin içinde UC... kanal ID veya 11 karakter video ID yakala
  const chFallback = input.match(/(UC[A-Za-z0-9_-]{22})/);
  if (chFallback) {
    return {
      type: 'channel',
      videoId: '',
      channelId: chFallback[1],
      embedUrl: `https://www.youtube.com/embed/live_stream?channel=${chFallback[1]}&autoplay=1&rel=0`,
      raw: rawInput
    };
  }

  const vidFallback = input.match(/(?:v=|\/live\/|\/embed\/|youtu\.be\/)([A-Za-z0-9_-]{11})/);
  if (vidFallback) {
    return {
      type: 'video',
      videoId: vidFallback[1],
      channelId: '',
      embedUrl: `https://www.youtube.com/embed/${vidFallback[1]}?autoplay=1&rel=0`,
      raw: rawInput
    };
  }

  return {
    type: 'custom',
    videoId: '',
    channelId: '',
    embedUrl: input,
    raw: rawInput
  };
}

function buildLiveChatUrl(videoId, hostname) {
  if (!videoId) return '';
  const domain = (hostname || 'localhost').split(':')[0];
  return `https://www.youtube.com/live_chat?v=${encodeURIComponent(videoId)}&embed_domain=${encodeURIComponent(domain)}`;
}

module.exports = {
  parseYouTubeInput,
  buildLiveChatUrl
};

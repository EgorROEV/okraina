import { defineConfig, type Plugin } from 'vite';

/**
 * Dev-only bridge for the Yandex Games SDK.
 * `/sdk.js` is proxied to yandex.ru/games/sdk/v2 when reachable; otherwise a local stub
 * emulates YaGames (ads, lite player, empty leaderboard/payments). Nothing is bundled into dist.
 */
const STUB = `(function(){
  var store = {};
  function read(){ try { return JSON.parse(localStorage.getItem('okraina.yastub') || '{}'); } catch (e) { return {}; } }
  function write(d){ try { localStorage.setItem('okraina.yastub', JSON.stringify(d)); } catch (e) {} }
  var lang = (navigator.language || 'ru').toLowerCase().indexOf('ru') === 0 ? 'ru' : 'en';
  var player = {
    getMode: function(){ return 'lite'; },
    getName: function(){ return ''; },
    getUniqueID: function(){ return 'stub-guest'; },
    getData: function(keys){ var d = read(); var out = {}; (keys || []).forEach(function(k){ if (k in d) out[k] = d[k]; }); return Promise.resolve(out); },
    setData: function(data){ var d = read(); Object.keys(data || {}).forEach(function(k){ d[k] = data[k]; }); write(d); return Promise.resolve(); }
  };
  var ysdk = {
    environment: { i18n: { lang: lang, tld: 'ru' }, app: { id: 'local-stub' } },
    features: { LoadingAPI: { ready: function(){ } }, GameplayAPI: { start: function(){ }, stop: function(){ } } },
    auth: { openAuthDialog: function(){ return Promise.reject(new Error('stub: no Yandex ID in local mode')); } },
    getPlayer: function(){ return Promise.resolve(player); },
    adv: {
      showFullscreenAdv: function(opts){
        var cb = (opts && opts.callbacks) || {};
        try { cb.onOpen && cb.onOpen(); } catch (e) {}
        setTimeout(function(){ try { cb.onClose && cb.onClose(true); } catch (e) {} }, 400);
      },
      showRewardedVideo: function(opts){
        var cb = (opts && opts.callbacks) || {};
        try { cb.onOpen && cb.onOpen(); } catch (e) {}
        setTimeout(function(){ try { cb.onRewarded && cb.onRewarded(); } catch (e) {} }, 900);
        setTimeout(function(){ try { cb.onClose && cb.onClose(); } catch (e) {} }, 1100);
      }
    },
    getLeaderboards: function(){ return Promise.reject(new Error('stub: leaderboard is not configured')); },
    getPayments: function(){ return Promise.reject(new Error('stub: payments are not configured')); }
  };
  window.YaGames = { init: function(){ return Promise.resolve(ysdk); } };
})();`;

function yandexSdkDevPlugin(): Plugin {
  return {
    name: 'okraina-yandex-sdk-dev',
    configureServer(server) {
      // Local development always uses the stub: the real SDK expects a Yandex Games iframe.
      // In production the page loads /sdk.js from the Yandex Games hosting.
      server.middlewares.use('/sdk.js', (_req, res) => {
        res.setHeader('Content-Type', 'application/javascript; charset=utf-8');
        res.setHeader('Cache-Control', 'no-store');
        res.end(STUB);
      });
    },
  };
}

export default defineConfig({
  base: '/',
  plugins: [yandexSdkDevPlugin()],
  server: {
    host: true,
    port: 3000,
    allowedHosts: true,
  },
  preview: {
    host: true,
    port: 3000,
    allowedHosts: true,
  },
  build: {
    target: 'es2020',
    outDir: 'dist',
    assetsDir: 'assets',
    sourcemap: false,
    chunkSizeWarningLimit: 1500,
  },
  test: {
    environment: 'node',
    include: ['tests/**/*.test.ts'],
  },
});

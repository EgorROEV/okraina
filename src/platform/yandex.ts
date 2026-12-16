import type { Lang, LeaderboardEntry, PlayerInfo } from '../game/types';
import type { IAPOffer } from '../ui-contract';

/**
 * Adapter around the official Yandex Games SDK (https://yandex.ru/dev/games/doc/ru/sdk).
 * Every call degrades gracefully when the game runs outside the Yandex Games portal.
 * Leaderboard name and product IDs are configured in the Developer Console — see docs/YANDEX_PUBLISH.md.
 */
export const LEADERBOARD_NAME = 'okraina_days';
export const IAP_REWARDS: Record<string, { meals?: number; steel?: number; wood?: number; components?: number; medicine?: number; research?: number }> = {
  okraina_supply_pack: { meals: 25, steel: 30, wood: 35 },
  okraina_research_pack: { research: 60 },
  okraina_medic_pack: { medicine: 12, meals: 10 },
};

declare global {
  interface Window {
    YaGames?: { init(options?: Record<string, unknown>): Promise<any> };
  }
}

type Sdk = any;

export class Platform {
  ysdk: Sdk | null = null;
  available = false;
  player: Sdk | null = null;
  playerInfo: PlayerInfo = { name: '', mode: 'guest', canAuth: false, cloud: false };
  lang: Lang = 'ru';
  leaderboardAvailable = false;
  leaderboardEntries: LeaderboardEntry[] = [];
  leaderboardLoading = false;
  adBusy = false;
  private iap: Sdk | null = null;
  private loadPromise: Promise<void> | null = null;

  async init(): Promise<void> {
    if (typeof window === 'undefined') return;
    try {
      if (!window.YaGames) {
        this.lang = this.systemLang();
        return;
      }
      const sdk = await window.YaGames.init({});
      this.ysdk = sdk;
      this.available = true;
      const sdkLang = String(sdk.environment?.i18n?.lang ?? '').toLowerCase();
      this.lang = sdkLang ? (sdkLang.startsWith('ru') ? 'ru' : 'en') : this.systemLang();
      try {
        sdk.features?.LoadingAPI?.ready?.();
      } catch {
        /* optional */
      }
      await this.loadPlayer(false);
    } catch (err) {
      console.warn('Yandex SDK init failed, running in local mode', err);
      this.available = false;
      this.ysdk = null;
    }
  }

  private systemLang(): Lang {
    try {
      return (navigator.language || 'ru').toLowerCase().startsWith('ru') ? 'ru' : 'en';
    } catch {
      return 'ru';
    }
  }

  async loadPlayer(interactiveAuth: boolean): Promise<PlayerInfo> {
    if (!this.available || !this.ysdk) {
      this.playerInfo = { name: '', mode: 'guest', canAuth: false, cloud: false };
      return this.playerInfo;
    }
    try {
      if (interactiveAuth) {
        await this.ysdk.auth.openAuthDialog();
      }
      this.player = await this.ysdk.getPlayer({ scopes: false });
      const mode = this.player.getMode?.() ?? 'lite';
      let name = '';
      try {
        name = this.player.getName?.() ?? '';
      } catch {
        name = '';
      }
      const isLite = mode === 'lite';
      this.playerInfo = { name: name || 'Гость', mode: isLite ? 'guest' : 'yandex', canAuth: isLite, cloud: !isLite };
    } catch {
      this.playerInfo = { name: 'Гость', mode: 'guest', canAuth: true, cloud: false };
      this.player = null;
    }
    return this.playerInfo;
  }

  async requestAuth(): Promise<boolean> {
    if (!this.available || !this.ysdk) return false;
    try {
      await this.ysdk.auth.openAuthDialog();
      const info = await this.loadPlayer(false);
      const ok = info.mode === 'yandex';
      if (ok) await this.initLeaderboard();
      return ok;
    } catch {
      return false;
    }
  }

  loadingReady(): void {
    try {
      this.ysdk?.features?.LoadingAPI?.ready?.();
    } catch {
      /* optional */
    }
  }

  gameplayStart(): void {
    try {
      this.ysdk?.features?.GameplayAPI?.start?.();
    } catch {
      /* optional */
    }
  }

  gameplayStop(): void {
    try {
      this.ysdk?.features?.GameplayAPI?.stop?.();
    } catch {
      /* optional */
    }
  }

  async cloudSave(data: unknown): Promise<boolean> {
    if (!this.available || !this.player || !this.playerInfo.cloud) return false;
    try {
      await this.player.setData({ save: data }, true);
      return true;
    } catch {
      return false;
    }
  }

  async cloudLoad(): Promise<unknown | null> {
    if (!this.available || !this.player) return null;
    try {
      const data = await this.player.getData(['save']);
      return data?.save ?? null;
    } catch {
      return null;
    }
  }

  async showFullscreen(): Promise<boolean> {
    if (!this.available || !this.ysdk || this.adBusy) return false;
    this.adBusy = true;
    return new Promise<boolean>((resolve) => {
      let done = false;
      const finish = (shown: boolean) => {
        if (done) return;
        done = true;
        this.adBusy = false;
        resolve(shown);
      };
      try {
        this.ysdk.adv.showFullscreenAdv({
          callbacks: {
            onClose: (wasShown?: boolean) => finish(!!wasShown),
            onError: () => finish(false),
          },
        });
        window.setTimeout(() => finish(false), 120000);
      } catch {
        finish(false);
      }
    });
  }

  async showRewarded(): Promise<'rewarded' | 'closed' | 'error'> {
    if (!this.available || !this.ysdk || this.adBusy) return 'error';
    this.adBusy = true;
    return new Promise<'rewarded' | 'closed' | 'error'>((resolve) => {
      let rewarded = false;
      let done = false;
      const finish = (result: 'rewarded' | 'closed' | 'error') => {
        if (done) return;
        done = true;
        this.adBusy = false;
        resolve(result);
      };
      try {
        this.ysdk.adv.showRewardedVideo({
          callbacks: {
            onRewarded: () => {
              rewarded = true;
            },
            onClose: () => finish(rewarded ? 'rewarded' : 'closed'),
            onError: () => finish('error'),
          },
        });
        window.setTimeout(() => finish(rewarded ? 'rewarded' : 'error'), 180000);
      } catch {
        finish('error');
      }
    });
  }

  async initLeaderboard(): Promise<void> {
    if (!this.available || !this.ysdk) return;
    this.leaderboardLoading = true;
    try {
      const lb = await this.getLb();
      const res = await lb.getEntries(LEADERBOARD_NAME, { quantityTop: 10, includeUser: true, quantityAround: 3 });
      const meRank = res?.userRank ? Number(res.userRank) : null;
      this.leaderboardEntries = (res?.entries ?? []).map((e: any) => ({
        rank: Number(e.rank ?? 0),
        name: String(e.player?.publicName || e.player?.uniqueName || '—'),
        score: Number(e.score ?? 0),
        isMe: meRank !== null && Number(e.rank ?? -1) === meRank,
      }));
      this.leaderboardAvailable = true;
    } catch {
      this.leaderboardAvailable = false;
      this.leaderboardEntries = [];
    } finally {
      this.leaderboardLoading = false;
    }
  }

  private async getLb(): Promise<any> {
    const ysdk = this.ysdk as any;
    if (ysdk && ysdk.leaderboards && typeof ysdk.leaderboards.getEntries === 'function') return ysdk.leaderboards;
    return await ysdk.getLeaderboards();
  }

  async submitScore(score: number): Promise<void> {
    if (!this.available || !this.ysdk) return;
    try {
      const lb = await this.getLb();
      await lb.setScore(LEADERBOARD_NAME, Math.round(score));
      this.leaderboardAvailable = true;
      await this.initLeaderboard();
    } catch {
      /* leaderboard is optional */
    }
  }

  async iapCatalog(): Promise<IAPOffer[]> {
    if (!this.available || !this.ysdk) return [];
    try {
      this.iap = await this.ysdk.getPayments({ signed: false });
      const catalog = await this.iap.getCatalog();
      if (!Array.isArray(catalog)) return [];
      const offers: IAPOffer[] = [];
      for (const item of catalog) {
        const id = String(item.id ?? '');
        if (!id || !(id in IAP_REWARDS)) continue;
        offers.push({
          id,
          title: String(item.title ?? id),
          description: String(item.description ?? ''),
          price: String(item.price ?? ''),
          icon: id.includes('research') ? 'flask-conical' : id.includes('medic') ? 'heart-pulse' : 'package',
        });
      }
      return offers;
    } catch {
      return [];
    }
  }

  async purchase(id: string): Promise<boolean> {
    if (!this.available || !this.ysdk) return false;
    try {
      if (!this.iap) this.iap = await this.ysdk.getPayments({ signed: false });
      const purchase = await this.iap.purchase({ id });
      try {
        if (purchase?.purchaseToken) await this.iap.consumePurchase(purchase.purchaseToken);
      } catch {
        /* consumable may already be consumed */
      }
      return true;
    } catch {
      return false;
    }
  }
}

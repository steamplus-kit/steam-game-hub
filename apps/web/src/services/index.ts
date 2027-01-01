import { SteamClient, type SteamApiConfig } from './steam-client';
import { ExchangeRateService } from './exchange-rate';
import { AIService } from './ai-service';
import { OfflineManager } from './offline-manager';
import { isTauri } from '../lib/tauri.js';
import { createApiTransport } from '../lib/api-transport.js';

export { SteamClient, type SteamApiConfig } from './steam-client';
export { ExchangeRateService } from './exchange-rate';
export { AIService } from './ai-service';
export { OfflineManager } from './offline-manager';
export { dlcService } from './dlc-service';
export type { DLCService } from './dlc-service';
export {
  detectFormat,
  parseCSV,
  parseGameData,
  parseTransactionData,
  parseLicenseData,
  parsePlayerData,
  parseBadgeData,
  parseCollectionData,
  parsePlaytimeData,
  parseWishlistData,
  importData,
  type DataFormat,
  type ImportResult,
  type PlayerData,
} from './data-parser';

let steamClient: SteamClient | null = null;
let exchangeRateService: ExchangeRateService | null = null;
let aiService: AIService | null = null;
let offlineManager: OfflineManager | null = null;

export function getSteamClient(config?: SteamApiConfig): SteamClient {
  if (!steamClient && config) {
    const clientConfig: SteamApiConfig = {
      ...config,
      // Tauri 形态下注入 transport
      ...(isTauri() ? { transport: createApiTransport() } : {}),
    };
    steamClient = new SteamClient(clientConfig);
  }
  return steamClient!;
}

export function getExchangeRateService(): ExchangeRateService {
  if (!exchangeRateService) {
    exchangeRateService = new ExchangeRateService();
  }
  return exchangeRateService;
}

export function getAIService(): AIService {
  if (!aiService) {
    aiService = new AIService();
  }
  return aiService;
}

export function getOfflineManager(): OfflineManager {
  if (!offlineManager) {
    offlineManager = new OfflineManager();
  }
  return offlineManager;
}

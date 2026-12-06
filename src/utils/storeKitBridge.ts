import { Capacitor, registerPlugin } from '@capacitor/core';

export type SubscriptionPlanId = 'monthly' | 'lifetime';

export interface StoreKitProductSpec {
  planId: SubscriptionPlanId;
  productId: string;
  title: string;
  priceDisplay: string;
  priceNumeric: number;
  trialDays: number;
  trialSummary: string;
  billingType: 'auto_renewable' | 'non_consumable';
}

/**
 * Live Apple App Store & Google Play Billing flags.
 * BOTH plans are configured for iOS App Store & Google Play Billing:
 *  - 7-Day Free Trial -> $4.99/month auto-renewing subscription (`com.leaffuse.pdfpro.monthly`)
 *  - $39.99 Lifetime License one-time non-consumable purchase (`com.leaffuse.pdfpro.lifetime`)
 */
export const ENABLE_MONTHLY_TRIAL_PLAN = true;
export const ENABLE_LIFETIME_PLAN = true;

/**
 * Shared Product IDs for Apple App Store Connect & Google Play Console:
 * - `com.leaffuse.pdfpro.monthly`: Auto-Renewable Subscription ($4.99/month) with 7-Day Free Trial Offer.
 * - `com.leaffuse.pdfpro.lifetime`: One-Time Non-Consumable In-App Purchase ($39.99 Lifetime License).
 */
export const STOREKIT_PRODUCTS: Record<SubscriptionPlanId, StoreKitProductSpec> = {
  monthly: {
    planId: 'monthly',
    productId: 'com.leaffuse.pdfpro.monthly',
    title: 'LeafFuse PDF Pro (Monthly)',
    priceDisplay: '$4.99/month',
    priceNumeric: 4.99,
    trialDays: 7,
    trialSummary: '7-Day Free Trial, then $4.99/month',
    billingType: 'auto_renewable',
  },
  lifetime: {
    planId: 'lifetime',
    productId: 'com.leaffuse.pdfpro.lifetime',
    title: 'LeafFuse PDF Pro (Lifetime)',
    priceDisplay: '$39.99',
    priceNumeric: 39.99,
    trialDays: 0,
    trialSummary: 'One-time purchase · $39.99 forever',
    billingType: 'non_consumable',
  },
};

export interface StoreKitActionResult {
  ok: boolean;
  entitled: boolean;
  planId?: SubscriptionPlanId;
  reason?: 'purchased' | 'restored' | 'cancelled' | 'storekit_not_linked' | 'error';
  message: string;
}

export interface ProEntitlementDetails {
  active: boolean;
  planId?: SubscriptionPlanId;
  isInTrial?: boolean;
  productId?: string;
}

const RegisteredNativeStoreKit = registerPlugin<any>('StoreKit');
const RegisteredNativePlayBilling = registerPlugin<any>('PlayBilling');

export function isAndroidBillingPlatform(): boolean {
  if (typeof window === 'undefined') return false;
  if (Capacitor.getPlatform() === 'android') return true;
  return /Android/i.test(navigator.userAgent || '') && Capacitor.isNativePlatform();
}

export function getStorePlatformName(): string {
  return isAndroidBillingPlatform() ? 'Google Play' : 'Apple App Store';
}

export function getStoreAccountName(): string {
  return isAndroidBillingPlatform() ? 'Google Play account' : 'Apple ID';
}

function getNativeStoreKitPlugin(): any {
  if (typeof window === 'undefined') return null;
  const isAndroid = isAndroidBillingPlatform();

  if (isAndroid) {
    if (Capacitor.isPluginAvailable('PlayBilling')) {
      return RegisteredNativePlayBilling;
    }
    if (Capacitor.isPluginAvailable('StoreKit')) {
      return RegisteredNativeStoreKit;
    }
  } else {
    if (Capacitor.isPluginAvailable('StoreKit')) {
      return RegisteredNativeStoreKit;
    }
    if (Capacitor.isPluginAvailable('PlayBilling')) {
      return RegisteredNativePlayBilling;
    }
  }

  const capPlugins = (Capacitor as any)?.Plugins || (window as any)?.Capacitor?.Plugins;
  if (!capPlugins) return null;
  if (isAndroid) {
    return capPlugins.PlayBilling || capPlugins.Purchases || capPlugins.InAppPurchase || capPlugins.StoreKit || null;
  }
  return capPlugins.StoreKit || capPlugins.Purchases || capPlugins.InAppPurchase || capPlugins.PlayBilling || null;
}

export function isNativeStoreKitAvailable(): boolean {
  return Capacitor.isNativePlatform() && getNativeStoreKitPlugin() !== null;
}

function withBridgeTimeout<T>(promise: Promise<T>, timeoutMs: number, fallbackValue: T): Promise<T> {
  return new Promise<T>((resolve) => {
    let settled = false;
    const timer = setTimeout(() => {
      if (!settled) {
        settled = true;
        resolve(fallbackValue);
      }
    }, timeoutMs);
    promise
      .then((val) => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(val);
        }
      })
      .catch(() => {
        if (!settled) {
          settled = true;
          clearTimeout(timer);
          resolve(fallbackValue);
        }
      });
  });
}

/**
 * Queries live localized prices from Apple StoreKit 2 (iOS) or Google Play Billing v7 (Android),
 * falling back cleanly to the configured prices ($4.99/month with 7-day trial & $39.99 Lifetime)
 * while products are still in Draft during Google Play closed testing or offline App Review sandboxes.
 */
export async function fetchLiveStoreKitProducts(): Promise<Record<SubscriptionPlanId, StoreKitProductSpec>> {
  const result: Record<SubscriptionPlanId, StoreKitProductSpec> = {
    monthly: { ...STOREKIT_PRODUCTS.monthly },
    lifetime: { ...STOREKIT_PRODUCTS.lifetime },
  };

  const plugin = getNativeStoreKitPlugin();
  if (!Capacitor.isNativePlatform() || !plugin) {
    return result;
  }

  try {
    const productIds = [STOREKIT_PRODUCTS.monthly.productId, STOREKIT_PRODUCTS.lifetime.productId];
    let products: any[] = [];

    if (typeof plugin.getProducts === 'function') {
      const res = await withBridgeTimeout<any>(
        plugin.getProducts({ productIdentifiers: productIds, productIds }),
        4000,
        null
      );
      products = Array.isArray(res?.products) ? res.products : Array.isArray(res) ? res : [];
    } else if (typeof plugin.getOfferings === 'function') {
      const res = await withBridgeTimeout<any>(plugin.getOfferings(), 4000, null);
      const pkgs = res?.current?.availablePackages || [];
      products = pkgs.map((p: any) => p?.product).filter(Boolean);
    }

    for (const p of products) {
      const id = p?.identifier || p?.productIdentifier || p?.productId || '';
      const localized = p?.priceString || p?.localizedPrice || p?.priceFormatted;
      if (!localized) continue;

      if (id === STOREKIT_PRODUCTS.monthly.productId) {
        const cleanPrice = localized.includes('/') ? localized : `${localized}/month`;
        result.monthly = {
          ...result.monthly,
          priceDisplay: cleanPrice,
          trialSummary: `7-Day Free Trial, then ${cleanPrice}`,
        };
      } else if (id === STOREKIT_PRODUCTS.lifetime.productId) {
        result.lifetime = {
          ...result.lifetime,
          priceDisplay: localized,
          trialSummary: `One-time purchase · ${localized} forever`,
        };
      }
    }
  } catch {
    // Keep configured fallback prices ($4.99/month & $39.99) — safe when products are in Draft
  }

  return result;
}

export async function checkProEntitlement(): Promise<boolean> {
  const details = await checkProEntitlementDetails();
  return details.active;
}

export async function checkProEntitlementDetails(): Promise<ProEntitlementDetails> {
  const plugin = getNativeStoreKitPlugin();
  if (!Capacitor.isNativePlatform() || !plugin) {
    return { active: false };
  }
  try {
    if (typeof plugin.getCustomerInfo === 'function') {
      const res = await withBridgeTimeout<any>(plugin.getCustomerInfo(), 4000, null);
      const activeMap = res?.customerInfo?.entitlements?.active;
      if (activeMap && Object.keys(activeMap).length > 0) {
        const firstKey = Object.keys(activeMap)[0];
        const ent = activeMap[firstKey];
        const prodId: string = ent?.productIdentifier || '';
        const isLifetime = prodId === STOREKIT_PRODUCTS.lifetime.productId;
        return {
          active: true,
          planId: isLifetime ? 'lifetime' : 'monthly',
          isInTrial: !isLifetime && ent?.periodType === 'TRIAL',
          productId: prodId || undefined,
        };
      }
    }
    if (typeof plugin.getEntitlements === 'function') {
      const res = await withBridgeTimeout<any>(plugin.getEntitlements(), 4000, null);
      const ids: string[] = Array.isArray(res?.productIds) ? res.productIds : [];
      const active = Boolean(res?.active || ids.length > 0);
      if (active) {
        const isLifetime = ids.includes(STOREKIT_PRODUCTS.lifetime.productId);
        return {
          active: true,
          planId: isLifetime ? 'lifetime' : 'monthly',
          isInTrial: !isLifetime && Boolean(res?.isInTrial),
          productId: isLifetime ? STOREKIT_PRODUCTS.lifetime.productId : ids[0],
        };
      }
    }
  } catch {
    return { active: false };
  }
  return { active: false };
}

export async function purchaseProPlan(planId: SubscriptionPlanId): Promise<StoreKitActionResult> {
  if (planId === 'monthly' && !ENABLE_MONTHLY_TRIAL_PLAN) {
    return {
      ok: false,
      entitled: false,
      reason: 'cancelled',
      message: 'Monthly trial subscription is currently unavailable.',
    };
  }
  if (planId === 'lifetime' && !ENABLE_LIFETIME_PLAN) {
    return {
      ok: false,
      entitled: false,
      reason: 'cancelled',
      message: 'Lifetime plan is not available in this release.',
    };
  }

  const spec = STOREKIT_PRODUCTS[planId];
  const plugin = getNativeStoreKitPlugin();
  const isAndroid = isAndroidBillingPlatform();
  const storeName = getStorePlatformName();

  if (!Capacitor.isNativePlatform() || !plugin) {
    return {
      ok: false,
      entitled: false,
      planId,
      reason: 'storekit_not_linked',
      message: isAndroid
        ? `Google Play Billing (${spec.productId} · ${spec.trialSummary}) activates once the Android release is approved on Google Play.`
        : `Live Apple StoreKit checkout runs in the iOS App Store build (${spec.productId} · ${spec.trialSummary}).`,
    };
  }

  try {
    if (typeof plugin.purchase === 'function') {
      const res = await plugin.purchase({ productId: spec.productId });
      if (res?.cancelled) {
        return {
          ok: false,
          entitled: false,
          planId,
          reason: 'cancelled',
          message: 'Purchase canceled.',
        };
      }
      const active = res?.purchased === true;
      return {
        ok: active,
        entitled: active,
        planId,
        reason: active ? 'purchased' : 'error',
        message: active
          ? spec.trialDays > 0
            ? `7-Day Free Trial activated (${spec.priceDisplay} after trial)!`
            : `LeafFuse PDF Pro Lifetime License (${spec.priceDisplay}) unlocked!`
          : res?.message || 'Purchase did not complete.',
      };
    }

    if (typeof plugin.purchaseProduct === 'function') {
      const res = await plugin.purchaseProduct({ productIdentifier: spec.productId });
      const active = Boolean(
        (res?.customerInfo?.entitlements?.active &&
          Object.keys(res.customerInfo.entitlements.active).length > 0) ||
          res?.purchased === true
      );
      return {
        ok: active,
        entitled: active,
        planId,
        reason: active ? 'purchased' : 'error',
        message: active
          ? spec.trialDays > 0
            ? `7-Day Free Trial activated (${spec.priceDisplay} after trial)!`
            : `LeafFuse PDF Pro Lifetime License (${spec.priceDisplay}) unlocked!`
          : 'Purchase did not complete.',
      };
    }

    return {
      ok: false,
      entitled: false,
      planId,
      reason: 'storekit_not_linked',
      message: `${storeName} purchase handler is not registered on the native bridge.`,
    };
  } catch (err: any) {
    if (err?.userCancelled || err?.code === '1' || /cancel/i.test(err?.message || '')) {
      return {
        ok: false,
        entitled: false,
        planId,
        reason: 'cancelled',
        message: 'Purchase canceled.',
      };
    }
    return {
      ok: false,
      entitled: false,
      planId,
      reason: 'error',
      message: err?.message || `Unable to connect to ${storeName}.`,
    };
  }
}

export async function restoreProPurchases(): Promise<StoreKitActionResult> {
  const plugin = getNativeStoreKitPlugin();
  const isAndroid = isAndroidBillingPlatform();
  const storeName = getStorePlatformName();
  const accountName = getStoreAccountName();

  if (!Capacitor.isNativePlatform() || !plugin || typeof plugin.restorePurchases !== 'function') {
    return {
      ok: false,
      entitled: false,
      reason: 'storekit_not_linked',
      message: isAndroid
        ? 'Restore Purchases runs via Google Play Billing once the Android release is active on Google Play.'
        : 'Restore Purchases runs via Apple StoreKit in the iOS App Store build.',
    };
  }

  try {
    const res = await plugin.restorePurchases();
    const active = Boolean(
      (res?.customerInfo?.entitlements?.active &&
        Object.keys(res.customerInfo.entitlements.active).length > 0) ||
        (Array.isArray(res?.transactions) && res.transactions.length > 0) ||
        res?.restored === true
    );
    return {
      ok: active,
      entitled: active,
      reason: 'restored',
      message: active
        ? 'Previous LeafFuse PDF Pro subscription or Lifetime License restored!'
        : `No active ${storeName} purchase found for this ${accountName}.`,
    };
  } catch (err: any) {
    return {
      ok: false,
      entitled: false,
      reason: 'error',
      message: err?.message || `Unable to restore purchases from ${storeName}.`,
    };
  }
}

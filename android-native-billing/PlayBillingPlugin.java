package com.leaffuse.pdfpro;

import android.app.Activity;
import androidx.annotation.NonNull;
import androidx.annotation.Nullable;

import com.android.billingclient.api.AcknowledgePurchaseParams;
import com.android.billingclient.api.BillingClient;
import com.android.billingclient.api.BillingClientStateListener;
import com.android.billingclient.api.BillingFlowParams;
import com.android.billingclient.api.BillingResult;
import com.android.billingclient.api.PendingPurchasesParams;
import com.android.billingclient.api.ProductDetails;
import com.android.billingclient.api.Purchase;
import com.android.billingclient.api.PurchasesUpdatedListener;
import com.android.billingclient.api.QueryProductDetailsParams;
import com.android.billingclient.api.QueryPurchasesParams;
import com.getcapacitor.JSArray;
import com.getcapacitor.JSObject;
import com.getcapacitor.Plugin;
import com.getcapacitor.PluginCall;
import com.getcapacitor.PluginMethod;
import com.getcapacitor.annotation.CapacitorPlugin;

import java.util.ArrayList;
import java.util.Collections;
import java.util.List;
import java.util.concurrent.atomic.AtomicInteger;

/**
 * Native Google Play Billing Library v7 Capacitor Plugin for LeafFuse PDF Pro
 * Supports:
 *  - com.leaffuse.pdfpro.monthly  (Subscription: 7-Day Free Trial offer -> $4.99/month)
 *  - com.leaffuse.pdfpro.lifetime (One-Time In-App Product: $39.99 Lifetime License)
 */
@CapacitorPlugin(name = "PlayBilling")
public class PlayBillingPlugin extends Plugin implements PurchasesUpdatedListener {

    public static final String PRODUCT_MONTHLY = "com.leaffuse.pdfpro.monthly";
    public static final String PRODUCT_LIFETIME = "com.leaffuse.pdfpro.lifetime";

    private BillingClient billingClient;
    private PluginCall pendingPurchaseCall;
    private String pendingPurchaseProductId;

    @Override
    public void load() {
        PendingPurchasesParams pendingParams = PendingPurchasesParams.newBuilder()
            .enableOneTimeProducts()
            .build();
        billingClient = BillingClient.newBuilder(getContext())
            .setListener(this)
            .enablePendingPurchases(pendingParams)
            .build();
        ensureConnected(null);
    }

    @Override
    protected void handleOnDestroy() {
        if (billingClient != null && billingClient.isReady()) {
            billingClient.endConnection();
        }
    }

    private void ensureConnected(@Nullable Runnable onReady) {
        if (billingClient == null) {
            if (onReady != null) onReady.run();
            return;
        }
        if (billingClient.isReady()) {
            if (onReady != null) onReady.run();
            return;
        }
        billingClient.startConnection(new BillingClientStateListener() {
            @Override
            public void onBillingSetupFinished(@NonNull BillingResult billingResult) {
                if (onReady != null) {
                    onReady.run();
                }
            }

            @Override
            public void onBillingServiceDisconnected() {
                // Next call will automatically reconnect via ensureConnected
            }
        });
    }

    private boolean isSubscriptionId(String productId) {
        return PRODUCT_MONTHLY.equals(productId) || productId.contains("monthly") || productId.contains("sub");
    }

    @Nullable
    private String pickBestSubscriptionOfferToken(ProductDetails details) {
        List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
        if (offers == null || offers.isEmpty()) return null;

        // Prefer an offer containing a free trial phase (priceAmountMicros == 0), such as the 7-day free trial
        for (ProductDetails.SubscriptionOfferDetails offer : offers) {
            List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
            for (ProductDetails.PricingPhase phase : phases) {
                if (phase.getPriceAmountMicros() == 0L) {
                    return offer.getOfferToken();
                }
            }
        }
        return offers.get(0).getOfferToken();
    }

    @Nullable
    private String extractFormattedPrice(ProductDetails details) {
        if (BillingClient.ProductType.SUBS.equals(details.getProductType())) {
            List<ProductDetails.SubscriptionOfferDetails> offers = details.getSubscriptionOfferDetails();
            if (offers != null && !offers.isEmpty()) {
                for (ProductDetails.SubscriptionOfferDetails offer : offers) {
                    List<ProductDetails.PricingPhase> phases = offer.getPricingPhases().getPricingPhaseList();
                    // Return the recurring paid phase price (e.g. "$4.99") rather than "$0.00" trial phase
                    for (int i = phases.size() - 1; i >= 0; i--) {
                        ProductDetails.PricingPhase phase = phases.get(i);
                        if (phase.getPriceAmountMicros() > 0L && phase.getFormattedPrice() != null) {
                            return phase.getFormattedPrice();
                        }
                    }
                }
            }
            return null;
        } else {
            ProductDetails.OneTimePurchaseOfferDetails oneTime = details.getOneTimePurchaseOfferDetails();
            return oneTime != null ? oneTime.getFormattedPrice() : null;
        }
    }

    @PluginMethod
    public void getProducts(PluginCall call) {
        ensureConnected(() -> {
            if (billingClient == null || !billingClient.isReady()) {
                JSObject empty = new JSObject();
                empty.put("products", new JSArray());
                call.resolve(empty);
                return;
            }

            List<String> requestedIds = new ArrayList<>();
            JSArray arr = call.getArray("productIds");
            if (arr == null) arr = call.getArray("productIdentifiers");
            if (arr != null) {
                for (int i = 0; i < arr.length(); i++) {
                    String id = arr.optString(i, "");
                    if (!id.isEmpty()) requestedIds.add(id);
                }
            }
            if (requestedIds.isEmpty()) {
                requestedIds.add(PRODUCT_MONTHLY);
                requestedIds.add(PRODUCT_LIFETIME);
            }

            List<QueryProductDetailsParams.Product> subsList = new ArrayList<>();
            List<QueryProductDetailsParams.Product> inappList = new ArrayList<>();
            for (String id : requestedIds) {
                if (isSubscriptionId(id)) {
                    subsList.add(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(id)
                        .setProductType(BillingClient.ProductType.SUBS)
                        .build());
                } else {
                    inappList.add(QueryProductDetailsParams.Product.newBuilder()
                        .setProductId(id)
                        .setProductType(BillingClient.ProductType.INAPP)
                        .build());
                }
            }

            List<JSObject> mappedProducts = Collections.synchronizedList(new ArrayList<>());
            int queriesCount = (subsList.isEmpty() ? 0 : 1) + (inappList.isEmpty() ? 0 : 1);
            if (queriesCount == 0) {
                JSObject res = new JSObject();
                res.put("products", new JSArray());
                call.resolve(res);
                return;
            }

            AtomicInteger remaining = new AtomicInteger(queriesCount);
            Runnable finishIfDone = () -> {
                if (remaining.decrementAndGet() == 0) {
                    JSArray outArr = new JSArray();
                    synchronized (mappedProducts) {
                        for (JSObject item : mappedProducts) {
                            outArr.put(item);
                        }
                    }
                    JSObject res = new JSObject();
                    res.put("products", outArr);
                    call.resolve(res);
                }
            };

            if (!subsList.isEmpty()) {
                QueryProductDetailsParams subsParams = QueryProductDetailsParams.newBuilder()
                    .setProductList(subsList)
                    .build();
                billingClient.queryProductDetailsAsync(subsParams, (result, detailsList) -> {
                    if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && detailsList != null) {
                        for (ProductDetails d : detailsList) {
                            JSObject obj = new JSObject();
                            obj.put("identifier", d.getProductId());
                            obj.put("productIdentifier", d.getProductId());
                            obj.put("productId", d.getProductId());
                            obj.put("title", d.getName());
                            obj.put("description", d.getDescription());
                            String price = extractFormattedPrice(d);
                            if (price != null) {
                                obj.put("priceString", price);
                                obj.put("localizedPrice", price);
                            }
                            mappedProducts.add(obj);
                        }
                    }
                    finishIfDone.run();
                });
            }

            if (!inappList.isEmpty()) {
                QueryProductDetailsParams inappParams = QueryProductDetailsParams.newBuilder()
                    .setProductList(inappList)
                    .build();
                billingClient.queryProductDetailsAsync(inappParams, (result, detailsList) -> {
                    if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && detailsList != null) {
                        for (ProductDetails d : detailsList) {
                            JSObject obj = new JSObject();
                            obj.put("identifier", d.getProductId());
                            obj.put("productIdentifier", d.getProductId());
                            obj.put("productId", d.getProductId());
                            obj.put("title", d.getName());
                            obj.put("description", d.getDescription());
                            String price = extractFormattedPrice(d);
                            if (price != null) {
                                obj.put("priceString", price);
                                obj.put("localizedPrice", price);
                            }
                            mappedProducts.add(obj);
                        }
                    }
                    finishIfDone.run();
                });
            }
        });
    }

    private void queryAllActivePurchases(PurchasesCallback callback) {
        if (billingClient == null || !billingClient.isReady()) {
            callback.onComplete(new ArrayList<>());
            return;
        }

        List<String> activeIds = Collections.synchronizedList(new ArrayList<>());
        AtomicInteger remaining = new AtomicInteger(2);

        Runnable done = () -> {
            if (remaining.decrementAndGet() == 0) {
                callback.onComplete(new ArrayList<>(activeIds));
            }
        };

        QueryPurchasesParams subsParams = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.SUBS)
            .build();
        billingClient.queryPurchasesAsync(subsParams, (result, purchases) -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (Purchase p : purchases) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                        acknowledgeIfNeeded(p);
                        activeIds.addAll(p.getProducts());
                    }
                }
            }
            done.run();
        });

        QueryPurchasesParams inappParams = QueryPurchasesParams.newBuilder()
            .setProductType(BillingClient.ProductType.INAPP)
            .build();
        billingClient.queryPurchasesAsync(inappParams, (result, purchases) -> {
            if (result.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (Purchase p : purchases) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                        acknowledgeIfNeeded(p);
                        activeIds.addAll(p.getProducts());
                    }
                }
            }
            done.run();
        });
    }

    private void acknowledgeIfNeeded(Purchase purchase) {
        if (!purchase.isAcknowledged() && billingClient != null && billingClient.isReady()) {
            AcknowledgePurchaseParams params = AcknowledgePurchaseParams.newBuilder()
                .setPurchaseToken(purchase.getPurchaseToken())
                .build();
            billingClient.acknowledgePurchase(params, billingResult -> {});
        }
    }

    @PluginMethod
    public void getEntitlements(PluginCall call) {
        ensureConnected(() -> queryAllActivePurchases(activeIds -> {
            JSArray arr = new JSArray();
            for (String id : activeIds) arr.put(id);
            JSObject res = new JSObject();
            res.put("active", !activeIds.isEmpty());
            res.put("productIds", arr);
            res.put("isInTrial", false);
            call.resolve(res);
        }));
    }

    @PluginMethod
    public void restorePurchases(PluginCall call) {
        ensureConnected(() -> queryAllActivePurchases(activeIds -> {
            JSArray arr = new JSArray();
            for (String id : activeIds) arr.put(id);
            JSObject res = new JSObject();
            res.put("restored", !activeIds.isEmpty());
            res.put("transactions", arr);
            res.put("productIds", arr);
            call.resolve(res);
        }));
    }

    @PluginMethod
    public void purchase(PluginCall call) {
        String productId = call.getString("productId");
        if (productId == null || productId.isEmpty()) {
            productId = call.getString("productIdentifier");
        }
        if (productId == null || productId.isEmpty()) {
            call.reject("Missing productId.");
            return;
        }

        final String targetProductId = productId;
        final String productType = isSubscriptionId(targetProductId)
            ? BillingClient.ProductType.SUBS
            : BillingClient.ProductType.INAPP;

        ensureConnected(() -> {
            if (billingClient == null || !billingClient.isReady()) {
                call.reject("Google Play Billing is currently unavailable on this device.");
                return;
            }

            Activity activity = getActivity();
            if (activity == null) {
                call.reject("Unable to launch Google Play checkout right now.");
                return;
            }

            QueryProductDetailsParams.Product product = QueryProductDetailsParams.Product.newBuilder()
                .setProductId(targetProductId)
                .setProductType(productType)
                .build();

            QueryProductDetailsParams params = QueryProductDetailsParams.newBuilder()
                .setProductList(Collections.singletonList(product))
                .build();

            billingClient.queryProductDetailsAsync(params, (result, detailsList) -> {
                if (result.getResponseCode() != BillingClient.BillingResponseCode.OK
                    || detailsList == null
                    || detailsList.isEmpty()) {
                    call.reject(
                        "Product " + targetProductId + " is currently in Draft in Google Play Console and will go live once the app is approved."
                    );
                    return;
                }

                ProductDetails details = detailsList.get(0);
                BillingFlowParams.ProductDetailsParams.Builder pdBuilder =
                    BillingFlowParams.ProductDetailsParams.newBuilder().setProductDetails(details);

                if (BillingClient.ProductType.SUBS.equals(productType)) {
                    String offerToken = pickBestSubscriptionOfferToken(details);
                    if (offerToken != null) {
                        pdBuilder.setOfferToken(offerToken);
                    }
                }

                BillingFlowParams flowParams = BillingFlowParams.newBuilder()
                    .setProductDetailsParamsList(Collections.singletonList(pdBuilder.build()))
                    .build();

                pendingPurchaseCall = call;
                pendingPurchaseProductId = targetProductId;

                activity.runOnUiThread(() -> {
                    BillingResult launchResult = billingClient.launchBillingFlow(activity, flowParams);
                    if (launchResult.getResponseCode() != BillingClient.BillingResponseCode.OK) {
                        if (pendingPurchaseCall != null) {
                            PluginCall failedCall = pendingPurchaseCall;
                            pendingPurchaseCall = null;
                            pendingPurchaseProductId = null;
                            failedCall.reject("Google Play checkout could not start (" + launchResult.getDebugMessage() + ").");
                        }
                    }
                });
            });
        });
    }

    @Override
    public void onPurchasesUpdated(@NonNull BillingResult billingResult, @Nullable List<Purchase> purchases) {
        if (pendingPurchaseCall == null) {
            if (billingResult.getResponseCode() == BillingClient.BillingResponseCode.OK && purchases != null) {
                for (Purchase p : purchases) {
                    if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                        acknowledgeIfNeeded(p);
                    }
                }
            }
            return;
        }

        PluginCall call = pendingPurchaseCall;
        String expectedId = pendingPurchaseProductId;
        pendingPurchaseCall = null;
        pendingPurchaseProductId = null;

        int code = billingResult.getResponseCode();
        if (code == BillingClient.BillingResponseCode.USER_CANCELED) {
            JSObject res = new JSObject();
            res.put("purchased", false);
            res.put("cancelled", true);
            call.resolve(res);
            return;
        }

        if (code == BillingClient.BillingResponseCode.ITEM_ALREADY_OWNED) {
            JSObject res = new JSObject();
            res.put("purchased", true);
            res.put("productId", expectedId != null ? expectedId : "");
            call.resolve(res);
            return;
        }

        if (code == BillingClient.BillingResponseCode.OK && purchases != null && !purchases.isEmpty()) {
            for (Purchase p : purchases) {
                if (p.getPurchaseState() == Purchase.PurchaseState.PURCHASED) {
                    acknowledgeIfNeeded(p);
                    JSObject res = new JSObject();
                    res.put("purchased", true);
                    res.put("productId", p.getProducts().isEmpty() ? (expectedId != null ? expectedId : "") : p.getProducts().get(0));
                    res.put("transactionId", p.getOrderId() != null ? p.getOrderId() : p.getPurchaseToken());
                    call.resolve(res);
                    return;
                } else if (p.getPurchaseState() == Purchase.PurchaseState.PENDING) {
                    JSObject res = new JSObject();
                    res.put("purchased", false);
                    res.put("pending", true);
                    res.put("message", "Purchase is pending approval in Google Play.");
                    call.resolve(res);
                    return;
                }
            }
        }

        call.reject("Google Play purchase failed: " + billingResult.getDebugMessage());
    }

    private interface PurchasesCallback {
        void onComplete(List<String> activeIds);
    }
}

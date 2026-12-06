# LeafFuse PDF Pro — Native Android Google Play Billing Setup (Play Billing Library v7)

Your app calls Google Play Billing automatically on Android via `src/utils/storeKitBridge.ts` using these exact Product IDs (matching iOS App Store Connect):

- **Monthly Subscription (7-Day Free Trial → $4.99/month):** `com.leaffuse.pdfpro.monthly`
- **Lifetime License ($39.99 One-Time Non-Consumable):** `com.leaffuse.pdfpro.lifetime`

## 1. Link `PlayBillingPlugin.java` in the Android Project (Codemagic / Android Studio)

1. Copy `android-native-billing/PlayBillingPlugin.java` into:
   `android/app/src/main/java/com/leaffuse/pdfpro/PlayBillingPlugin.java`
2. In `android/app/build.gradle` inside `dependencies { ... }`, add Google Play Billing Library v7:
   ```gradle
   implementation "com.android.billingclient:billing:7.1.1"
   ```
3. In `android/app/src/main/AndroidManifest.xml`, ensure the Play Billing permission is present:
   ```xml
   <uses-permission android:name="com.android.vending.BILLING" />
   ```
4. Register the plugin in `android/app/src/main/java/com/leaffuse/pdfpro/MainActivity.java`:
   ```java
   package com.leaffuse.pdfpro;

   import android.os.Bundle;
   import com.getcapacitor.BridgeActivity;

   public class MainActivity extends BridgeActivity {
       @Override
       public void onCreate(Bundle savedInstanceState) {
           registerPlugin(PlayBillingPlugin.class);
           super.onCreate(savedInstanceState);
       }
   }
   ```

## 2. Create Products in Google Play Console (Leave in **Draft** During 12-Tester Closed Testing)

Upload the `v1.3.7` `.aab` build to your Closed Testing track first so Google Play detects the `com.android.vending.BILLING` permission, then under **Monetize with Play → Products**:

1. **Subscriptions → Create subscription**
   - Product ID: `com.leaffuse.pdfpro.monthly`
   - Name: `LeafFuse PDF Pro (Monthly)`
   - Base Plan: Auto-renewing, **1 Month**, **$4.99**
   - Offer: **Free Trial**, **7 Days** (1 Week), Eligibility: New customer acquisition
   - Status: **Leave in Draft** until your 12-tester closed testing & production review are approved (then click **Activate**).

2. **In-app products → Create product**
   - Product ID: `com.leaffuse.pdfpro.lifetime`
   - Name: `LeafFuse PDF Pro (Lifetime License)`
   - Price: **$39.99** (One-time non-consumable)
   - Status: **Leave in Draft** until your app is approved (then click **Activate**).

# LeafFuse PDF Pro — Native Apple StoreKit 2 Setup (Xcode + App Store Connect)

Your app already calls native Apple StoreKit 2 via `src/utils/storeKitBridge.ts` using these exact Product IDs:
- **Monthly Subscription (7-Day Free Trial -> $4.99/month):** `com.leaffuse.pdfpro.monthly`
- **Lifetime License ($39.99 One-Time Non-Consumable):** `com.leaffuse.pdfpro.lifetime`

## 1. Add the Native StoreKit 2 Plugin in Xcode (2 minutes)
1. On your Mac, run:
   ```bash
   npm install
   npx cap add ios
   npx cap sync ios
   npx cap open ios
   ```
2. Drag `ios-native-storekit/StoreKitPlugin.swift` into Xcode under `App/App/` (check **"Copy items if needed"** and ensure target **App** is checked).
3. In Xcode, open `App/App/AppDelegate.swift` or create a custom `BridgeViewController.swift` subclass of `CAPBridgeViewController` (and set `Main.storyboard`'s initial View Controller class to `BridgeViewController`) with:
   ```swift
   import UIKit
   import Capacitor

   class BridgeViewController: CAPBridgeViewController {
       override open func capacitorDidLoad() {
           bridge?.registerPluginInstance(StoreKitPlugin())
       }
   }
   ```
4. Select Target **App** -> **Signing & Capabilities** -> click **+ Capability** -> add **In-App Purchase**.
5. Merge the document types from `ios-info-plist-document-types.xml` into `ios/App/App/Info.plist`.

## 2. Configure App Store Connect So Pricing Goes Live Automatically on Approval
1. **Agreements, Tax, and Banking:** Make sure your **Paid Applications Agreement** is **Active**.
2. **Subscriptions:** Create a Subscription Group (`LeafFuse PDF Pro`) -> add **Auto-Renewable Subscription**:
   - Product ID: `com.leaffuse.pdfpro.monthly`
   - Duration: **1 Month**
   - Price: **$4.99**
   - Introductory Offer: **Free** for **1 Week (7 Days)** (All Countries/Regions)
   - Add Localization + Review Screenshot -> status becomes **Ready to Submit**.
3. **In-App Purchases:** Add **Non-Consumable**:
   - Product ID: `com.leaffuse.pdfpro.lifetime`
   - Price: **$39.99**
   - Add Localization + Review Screenshot -> status becomes **Ready to Submit**.
4. **App Store Submission Page:**
   - Under **In-App Purchases and Subscriptions**, click **+** and attach **both** `com.leaffuse.pdfpro.monthly` and `com.leaffuse.pdfpro.lifetime`.
   - Under **Version Release**, select **Automatically release this version**.
   - Click **Submit to App Review** — Apple approves the app and both prices together and they go live immediately upon approval.

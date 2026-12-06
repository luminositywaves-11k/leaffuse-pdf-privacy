import Foundation
import Capacitor
import StoreKit

/// Native Apple StoreKit 2 Capacitor Plugin for LeafFuse PDF Pro
/// Supports:
///  - com.leaffuse.pdfpro.monthly (7-Day Free Trial -> $4.99/month Auto-Renewable Subscription)
///  - com.leaffuse.pdfpro.lifetime ($39.99 One-Time Non-Consumable Lifetime License)
@objc(StoreKitPlugin)
public class StoreKitPlugin: CAPPlugin, CAPBridgedPlugin {
    public let identifier = "StoreKitPlugin"
    public let jsName = "StoreKit"
    public let pluginMethods: [CAPPluginMethod] = [
        CAPPluginMethod(name: "getProducts", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "getEntitlements", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "purchase", returnType: CAPPluginReturnPromise),
        CAPPluginMethod(name: "restorePurchases", returnType: CAPPluginReturnPromise)
    ]

    private var updatesTask: Task<Void, Never>?

    override public func load() {
        if #available(iOS 15.0, *) {
            updatesTask = Task.detached {
                for await result in Transaction.updates {
                    if case .verified(let transaction) = result {
                        await transaction.finish()
                    }
                }
            }
        }
    }

    deinit {
        updatesTask?.cancel()
    }

    @objc func getProducts(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.resolve(["products": []])
            return
        }

        let ids = (call.getArray("productIdentifiers", String.self)
            ?? call.getArray("productIds", String.self)
            ?? ["com.leaffuse.pdfpro.monthly", "com.leaffuse.pdfpro.lifetime"])

        Task {
            do {
                let products = try await Product.products(for: ids)
                let mapped: [[String: Any]] = products.map { product in
                    [
                        "identifier": product.id,
                        "productIdentifier": product.id,
                        "productId": product.id,
                        "title": product.displayName,
                        "description": product.description,
                        "priceString": product.displayPrice,
                        "localizedPrice": product.displayPrice
                    ]
                }
                call.resolve(["products": mapped])
            } catch {
                call.reject("Failed to load App Store products: \(error.localizedDescription)")
            }
        }
    }

    @objc func getEntitlements(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.resolve(["active": false, "productIds": [], "isInTrial": false])
            return
        }

        Task {
            var activeProductIds: [String] = []
            var isInTrial = false

            for await result in Transaction.currentEntitlements {
                if case .verified(let transaction) = result {
                    if transaction.revocationDate == nil {
                        activeProductIds.append(transaction.productID)
                        if transaction.offerType == .introductory {
                            isInTrial = true
                        }
                    }
                }
            }

            call.resolve([
                "active": !activeProductIds.isEmpty,
                "productIds": activeProductIds,
                "isInTrial": isInTrial
            ])
        }
    }

    @objc func purchase(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0 or later.")
            return
        }

        guard let productId = call.getString("productId") ?? call.getString("productIdentifier"),
              !productId.isEmpty else {
            call.reject("Missing productId.")
            return
        }

        Task {
            do {
                let products = try await Product.products(for: [productId])
                guard let product = products.first else {
                    call.reject("Product \(productId) was not found in App Store Connect. Make sure it is created and Ready to Submit.")
                    return
                }

                let result = try await product.purchase()
                switch result {
                case .success(let verification):
                    switch verification {
                    case .verified(let transaction):
                        await transaction.finish()
                        call.resolve([
                            "purchased": true,
                            "productId": transaction.productID,
                            "transactionId": String(transaction.id)
                        ])
                    case .unverified(_, let verificationError):
                        call.reject("Purchase verification failed: \(verificationError.localizedDescription)")
                    }
                case .userCancelled:
                    call.resolve([
                        "purchased": false,
                        "cancelled": true
                    ])
                case .pending:
                    call.resolve([
                        "purchased": false,
                        "pending": true,
                        "message": "Purchase is pending approval (Ask to Buy)."
                    ])
                @unknown default:
                    call.resolve(["purchased": false])
                }
            } catch {
                call.reject("Purchase failed: \(error.localizedDescription)")
            }
        }
    }

    @objc func restorePurchases(_ call: CAPPluginCall) {
        guard #available(iOS 15.0, *) else {
            call.reject("StoreKit 2 requires iOS 15.0 or later.")
            return
        }

        Task {
            do {
                try await AppStore.sync()
                var restoredIds: [String] = []
                for await result in Transaction.currentEntitlements {
                    if case .verified(let transaction) = result {
                        if transaction.revocationDate == nil {
                            restoredIds.append(transaction.productID)
                        }
                    }
                }
                call.resolve([
                    "restored": !restoredIds.isEmpty,
                    "transactions": restoredIds,
                    "productIds": restoredIds
                ])
            } catch {
                call.reject("Restore purchases failed: \(error.localizedDescription)")
            }
        }
    }
}

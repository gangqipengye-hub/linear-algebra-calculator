# Exact matrix performance candidate

Base: 472380877be587a718a6b9bdf2718325adc8c2db (Android 1.0.6).

The internal determinant helper used by cofactors, adjugates and Cramer's rule now clears denominators per row and uses fraction-free Bareiss elimination. The visible determinant calculation and its teaching steps are unchanged. No floating-point approximation is introduced.

Before merging:
- Run `npm ci`, `npm test`, and `npm run build` from a clean checkout.
- Review and commit regenerated `dist/js/workspace.js` (the app bundles the math source). The existing browser/Android bundle still contains the old implementation until rebuilt; do not publish this candidate as-is.
- Repeat `npm test`, measure representative 8×8 adjugate and Cramer operations on the same Android device with the same matrices, and confirm identical results.
- Build and test the APK. Real-device performance and release signing are not verified.

No version bump or release submission is included.

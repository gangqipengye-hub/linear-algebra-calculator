# Exact matrix performance validation

Base: 472380877be587a718a6b9bdf2718325adc8c2db (Android 1.0.6).

The internal determinant helper used by cofactors, adjugates and Cramer's rule now clears denominators per row and uses fraction-free Bareiss elimination. The visible determinant calculation and its teaching steps are unchanged. No floating-point approximation is introduced.

## Validation on 2026-12-04

The Android 1.0.7 integration rebuilt `dist/js/workspace.js`; the bundled workbench now includes the optimized helper. `npm test` passes 40 tests, including exact nonzero adjugates for singular fractional matrices and multiple pivot swaps. The teaching steps for the visible determinant operation remain unchanged.

An independent rational Laplace-expansion comparison covered 256 matrices (32 of each size from 1 through 8, seed `0x62a57a`), including zero diagonal entries, repeated rows, negative values and denominators from `[1, 2, 3, 5, 7, 11, 13]`. All 6,528 cofactor comparisons matched. Cramer's rule and Gaussian elimination agreed for the 191 nonsingular samples; 65 samples were singular. No input mutation was observed.

### Local Node microbenchmark

Each implementation was warmed up 12 times, then sampled 60 times in alternating order in the same process. Results were compared with `main` at the base commit above. Values below are medians from one local run, not Android or ColorOS device measurements.

| 8×8 input | Operation | Base | Optimized |
| --- | --- | ---: | ---: |
| Dense integers | Cofactor | 0.1105 ms | 0.0559 ms |
| Dense integers | Adjugate | 1.7207 ms | 0.9243 ms |
| Dense integers | Cramer | 0.4578 ms | 0.1907 ms |
| Dense fractions | Cofactor | 0.2677 ms | 0.0954 ms |
| Dense fractions | Adjugate | 13.5741 ms | 1.2939 ms |
| Dense fractions | Cramer | 3.6268 ms | 0.4551 ms |

Benchmark matrices:

```js
const denominators = [1, 2, 3, 5, 7, 11, 13];
const dense = Array.from({ length: 8 }, (_, i) =>
  Array.from({ length: 8 }, (_, j) =>
    String(((i * 19 + j * 13 + i * j * 7) % 23) - 11 + (i === j ? 13 : 0))
  )
);
const fraction = dense.map((row, i) => row.map((value, j) =>
  `${value}/${denominators[(i * 3 + j) % denominators.length]}`
));
```

Real-device responsiveness and performance still require comparison on the same Android device with these inputs. APK build verification, interaction coverage, and remaining device checks are tracked in [the Android validation record](android-1.0.7-validation.md). No store submission is included.

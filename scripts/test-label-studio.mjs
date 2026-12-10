import assert from 'node:assert/strict';
import test from 'node:test';
import {
  calculateLabelSheetOrderPrice,
  findOptimalSheetCombination,
  getFullSheetUnitPrice,
} from '../src/features/tools/label-studio/labelPricing.ts';
import {
  calculateReverseSheets,
  calculateSheetFit,
  calculateStandardYields,
  evaluatePrintDpi,
} from '../src/features/tools/label-studio/sheetCalculator.ts';
import {
  analyzeAlphaMaskFromRgba,
  buildFullSheetSignMasterSvg,
  buildSignMasterCutGeometry,
  buildSignMasterSvgDocument,
} from '../src/features/tools/label-studio/contourEngine.ts';

test('calculateStandardYields computes 90x90, 90x45, 45x45 and internal custom sheets with 1mm gap', () => {
  const yields = calculateStandardYields({
    labelWidthCm: 5,
    labelHeightCm: 5,
    gapMm: 1,
    marginMm: 0,
    allowRotation: true,
    customSheet: { widthCm: 115, heightCm: 100 },
  });

  // floor((90 + 0.1) / 5.1) = 17 => 17 * 17 = 289
  assert.equal(yields.full.columns, 17);
  assert.equal(yields.full.rows, 17);
  assert.equal(yields.full.totalLabels, 289);

  // 90x45: floor((45 + 0.1) / 5.1) = 8 => 17 * 8 = 136
  assert.equal(yields.half.columns, 17);
  assert.equal(yields.half.rows, 8);
  assert.equal(yields.half.totalLabels, 136);

  // 45x45: 8 * 8 = 64
  assert.equal(yields.quarter.totalLabels, 64);

  // 115x100: floor(115.1 / 5.1) = 22, floor(100.1 / 5.1) = 19 => 418
  assert.ok(yields.custom);
  assert.equal(yields.custom.columns, 22);
  assert.equal(yields.custom.rows, 19);
  assert.equal(yields.custom.totalLabels, 418);
});

test('calculateSheetFit chooses 90-degree rotation when it yields more labels', () => {
  const fit = calculateSheetFit({
    sheetWidthCm: 90,
    sheetHeightCm: 45,
    labelWidthCm: 10,
    labelHeightCm: 4.5,
    gapMm: 1,
    allowRotation: true,
  });

  // 0°: 8 cols (10.1cm) x 9 rows (4.6cm) = 72
  // 90°: 19 cols (4.6cm) x 4 rows (10.1cm) = 76 -> rotated wins!
  assert.equal(fit.rotated, true);
  assert.equal(fit.totalLabels, 76);
});

test('confirmed tiered pricing matches Vinil Normal and Vinil Normal + Laminación rules', () => {
  assert.equal(getFullSheetUnitPrice('vinil_normal', 1), 15);
  assert.equal(getFullSheetUnitPrice('vinil_normal', 2), 15);
  assert.equal(getFullSheetUnitPrice('vinil_normal', 3), 12);
  assert.equal(getFullSheetUnitPrice('vinil_normal', 9), 12);
  assert.equal(getFullSheetUnitPrice('vinil_normal', 10), 8);

  assert.equal(getFullSheetUnitPrice('vinil_laminado', 1), 20);
  assert.equal(getFullSheetUnitPrice('vinil_laminado', 3), 15);
  assert.equal(getFullSheetUnitPrice('vinil_laminado', 10), 12);

  const halfNormal = calculateLabelSheetOrderPrice({
    material: 'vinil_normal',
    fullSheets: 0,
    halfSheets: 1,
    includeDesign: true,
  });
  assert.equal(halfNormal.materialTotal, 8);
  assert.equal(halfNormal.designTotal, 5);
  assert.equal(halfNormal.total, 13);

  const halfLam = calculateLabelSheetOrderPrice({
    material: 'vinil_laminado',
    fullSheets: 0,
    halfSheets: 1,
    includeDesign: false,
  });
  assert.equal(halfLam.materialTotal, 10);
  assert.equal(halfLam.total, 10);
});

test('reverse sheet calculation computes exact sheets for 1000 labels of 5x5cm and optimizes half-sheet combo', () => {
  const reverse = calculateReverseSheets({
    targetLabels: 1000,
    labelWidthCm: 5,
    labelHeightCm: 5,
    gapMm: 1,
  });

  assert.equal(reverse.labelsPerFullSheet, 289);
  assert.equal(reverse.exactFullSheetsNeeded, 4); // 4 * 289 = 1156

  // 4 full sheets of vinil_normal: 4 * $12 = $48
  // 3 full sheets + 1 half sheet: 3 * $12 + $8 = $44 (cheaper, produces 3*289+136 = 1003 labels!)
  const optimalNormal = reverse.optimalByMaterial.vinil_normal;
  assert.ok(optimalNormal);
  assert.equal(optimalNormal.fullSheets, 3);
  assert.equal(optimalNormal.halfSheets, 1);
  assert.equal(optimalNormal.totalLabelsProduced, 1003);
  assert.equal(optimalNormal.materialTotal, 44);
  assert.equal(optimalNormal.usedHalfCombo, true);

  // Also test findOptimalSheetCombination when full sheets alone is cheaper (e.g. 3+ tier drop)
  const tenSheetsThreshold = findOptimalSheetCombination('vinil_normal', 2700, 289, 136);
  assert.ok(tenSheetsThreshold);
  assert.equal(tenSheetsThreshold.fullSheets, 10);
  assert.equal(tenSheetsThreshold.materialTotal, 80);
});

test('contourEngine extracts SignMaster CutContour SVG paths with positive and negative offsets', () => {
  const w = 60;
  const h = 60;
  const rgba = new Uint8ClampedArray(w * h * 4);
  // Paint an opaque 30x30 square in the center
  for (let y = 15; y < 45; y++) {
    for (let x = 15; x < 45; x++) {
      const idx = (y * w + x) * 4;
      rgba[idx] = 255;
      rgba[idx + 1] = 255;
      rgba[idx + 2] = 255;
      rgba[idx + 3] = 255;
    }
  }

  const analysis = analyzeAlphaMaskFromRgba({
    rgba,
    width: w,
    height: h,
    labelWidthMm: 60,
    labelHeightMm: 60,
  });

  assert.equal(analysis.hasTransparency, true);

  const outerCut = buildSignMasterCutGeometry({
    shape: 'personalizada-png',
    labelWidthCm: 6,
    labelHeightCm: 6,
    offsetMm: 2.5,
    finish: 'redondeado',
    alphaAnalysis: analysis,
  });
  assert.ok(outerCut.paths.length >= 1);
  assert.equal(outerCut.strokeLinejoin, 'round');

  const innerCut = buildSignMasterCutGeometry({
    shape: 'personalizada-png',
    labelWidthCm: 6,
    labelHeightCm: 6,
    offsetMm: -2,
    finish: 'punteado',
    alphaAnalysis: analysis,
  });
  assert.ok(innerCut.paths.length >= 1);
  assert.ok(Boolean(innerCut.strokeDasharray));

  const svg = buildSignMasterSvgDocument({
    geometry: outerCut,
    labelName: 'test-logo',
  });
  assert.ok(svg.includes('id="CutContour"'));
  assert.ok(svg.includes('#FF00FF'));
  assert.ok(svg.includes('mm"'));
});

test('evaluatePrintDpi classifies optimal, acceptable, and low resolution accurately', () => {
  // 1200px on 10cm (~305 DPI) -> optimal
  const opt = evaluatePrintDpi(1200, 1200, 10, 10);
  assert.equal(opt.quality, 'optimal');
  assert.ok(opt.effectiveDpi >= 300);

  // 400px on 10cm (~102 DPI) -> low
  const low = evaluatePrintDpi(400, 400, 10, 10);
  assert.equal(low.quality, 'low');
  assert.ok(low.effectiveDpi < 150);
  assert.ok(low.maxRecommendedWidthCm < 4);
});

test('buildFullSheetSignMasterSvg emits full sheet dimensions, CutContour instances, and registration marks', () => {
  const fit = calculateSheetFit({
    sheetWidthCm: 90,
    sheetHeightCm: 45,
    labelWidthCm: 10,
    labelHeightCm: 10,
    gapMm: 1,
    allowRotation: false,
  });
  // floor(90.1 / 10.1) = 8, floor(45.1 / 10.1) = 4 -> 32 labels
  assert.equal(fit.totalLabels, 32);

  const geom = buildSignMasterCutGeometry({
    shape: 'cuadrada-redondeada',
    labelWidthCm: 10,
    labelHeightCm: 10,
    cornerRadiusMm: 4,
    offsetMm: 1.5,
    finish: 'redondeado',
  });

  const sheetSvg = buildFullSheetSignMasterSvg({
    fit,
    geometry: geom,
    includeRegistrationMarks: true,
  });

  assert.ok(sheetSvg.includes('width="900.00mm"'));
  assert.ok(sheetSvg.includes('height="450.00mm"'));
  assert.ok(sheetSvg.includes('id="RegistrationMarks"'));
  assert.ok(sheetSvg.includes('id="CutContour"'));
  const pathCount = (sheetSvg.match(/<path /g) || []).length;
  assert.equal(pathCount, 32);
});

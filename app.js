(function () {
  var EMPTY_CELL_ID = "__empty__";
  var ALPHA_THRESHOLD = 84;
  var marketData = window.BEAD_MARKET_DATA || { palettes: [], marketNotes: [] };
  var paletteIndex = {};
  var state = {
    sourceImage: null,
    sourceFileName: "",
    sourceAspect: 1,
    cols: 64,
    rows: 64,
    lockAspect: true,
    maxColors: 18,
    boardCells: 29,
    dither: true,
    showGrid: true,
    autoSubject: true,
    selectedPaletteId: "perler-classic-starter",
    selectedColorId: null,
    grid: [],
    gridWidth: 0,
    gridHeight: 0,
    imageAnalysis: null,
    analysisKey: "",
    subjectDetectionMode: "full",
  };
  var paintState = {
    active: false,
    lastKey: "",
    refreshTimer: 0,
  };

  var els = {
    imageUpload: document.getElementById("imageUpload"),
    paletteSelect: document.getElementById("paletteSelect"),
    colsInput: document.getElementById("colsInput"),
    rowsInput: document.getElementById("rowsInput"),
    lockAspect: document.getElementById("lockAspect"),
    maxColorsInput: document.getElementById("maxColorsInput"),
    boardSizeInput: document.getElementById("boardSizeInput"),
    ditherToggle: document.getElementById("ditherToggle"),
    gridToggle: document.getElementById("gridToggle"),
    subjectToggle: document.getElementById("subjectToggle"),
    generateBtn: document.getElementById("generateBtn"),
    resetBtn: document.getElementById("resetBtn"),
    refreshSheetBtn: document.getElementById("refreshSheetBtn"),
    exportBtn: document.getElementById("exportBtn"),
    printBtn: document.getElementById("printBtn"),
    sourcePreviewImage: document.getElementById("sourcePreviewImage"),
    sourcePlaceholder: document.getElementById("sourcePlaceholder"),
    sourceMeta: document.getElementById("sourceMeta"),
    pixelCanvas: document.getElementById("pixelCanvas"),
    patternCanvas: document.getElementById("patternCanvas"),
    editorSummary: document.getElementById("editorSummary"),
    heroBeadCount: document.getElementById("heroBeadCount"),
    heroBeadMeta: document.getElementById("heroBeadMeta"),
    usageMeta: document.getElementById("usageMeta"),
    usageList: document.getElementById("usageList"),
    paletteMeta: document.getElementById("paletteMeta"),
    paletteSwatches: document.getElementById("paletteSwatches"),
    selectedColorCard: document.getElementById("selectedColorCard"),
    marketOverview: document.getElementById("marketOverview"),
  };

  function init() {
    enrichPalettes();
    buildPaletteOptions();
    bindEvents();
    renderMarketOverview();
    syncControlsFromState();
    renderPaletteMeta();
    renderSelectedColorCard();
    renderPaletteSwatches();
    clearPattern();
    drawEmptyCanvas(els.pixelCanvas, "像素编辑区", "上传图片后点击“生成像素图”");
    drawEmptyCanvas(els.patternCanvas, "拼豆图纸", "图纸会在生成后显示在这里");
  }

  function enrichPalettes() {
    marketData.palettes.forEach(function (palette) {
      palette.colors.forEach(function (swatch) {
        swatch.rgb = hexToRgb(swatch.hex);
      });
      palette.colorMap = {};
      palette.colors.forEach(function (swatch) {
        palette.colorMap[swatch.id] = swatch;
      });
      paletteIndex[palette.id] = palette;
    });
  }

  function buildPaletteOptions() {
    els.paletteSelect.innerHTML = marketData.palettes
      .map(function (palette) {
        var selected = palette.id === state.selectedPaletteId ? " selected" : "";
        return '<option value="' + palette.id + '"' + selected + ">" + escapeHtml(palette.label) + "</option>";
      })
      .join("");
  }

  function bindEvents() {
    els.imageUpload.addEventListener("change", handleImageUpload);
    els.paletteSelect.addEventListener("change", function () {
      state.selectedPaletteId = els.paletteSelect.value;
      var palette = getSelectedPalette();
      state.boardCells = palette.boardCells || state.boardCells;
      if (
        state.selectedColorId !== EMPTY_CELL_ID &&
        (!state.selectedColorId || !palette.colorMap[state.selectedColorId])
      ) {
        state.selectedColorId = palette.colors[0] ? palette.colors[0].id : EMPTY_CELL_ID;
      }
      syncControlsFromState();
      renderPaletteMeta();
      renderSelectedColorCard();
      renderPaletteSwatches();
      if (state.sourceImage) {
        generatePattern();
      }
    });
    els.colsInput.addEventListener("input", function () {
      if (els.lockAspect.checked && state.sourceImage) {
        syncRowsByAspect();
      }
    });
    els.lockAspect.addEventListener("change", function () {
      state.lockAspect = els.lockAspect.checked;
      if (state.lockAspect && state.sourceImage) {
        syncRowsByAspect();
      }
    });
    els.subjectToggle.addEventListener("change", function () {
      state.autoSubject = els.subjectToggle.checked;
      invalidateAnalysisCache();
      if (state.sourceImage && els.lockAspect.checked) {
        syncRowsByAspect();
      }
      if (state.sourceImage) {
        generatePattern();
      }
    });
    els.generateBtn.addEventListener("click", generatePattern);
    els.resetBtn.addEventListener("click", function () {
      if (state.sourceImage) {
        invalidateAnalysisCache();
        generatePattern();
        return;
      }
      clearPattern();
    });
    els.refreshSheetBtn.addEventListener("click", renderPatternOutputs);
    els.exportBtn.addEventListener("click", exportPatternSheet);
    els.printBtn.addEventListener("click", function () {
      if (!state.grid.length) {
        window.alert("请先生成图纸。");
        return;
      }
      renderPatternOutputs();
      window.print();
    });
    els.ditherToggle.addEventListener("change", function () {
      state.dither = els.ditherToggle.checked;
    });
    els.gridToggle.addEventListener("change", function () {
      state.showGrid = els.gridToggle.checked;
      renderPixelCanvas();
    });
    var pixelCanvas = els.pixelCanvas;
    pixelCanvas.addEventListener("contextmenu", function (event) {
      event.preventDefault();
      if (!state.grid.length) {
        return;
      }
      sampleColorFromEvent(event);
    });
    pixelCanvas.addEventListener("pointerdown", function (event) {
      if (!state.grid.length || event.button !== 0) {
        return;
      }
      paintState.active = true;
      paintState.lastKey = "";
      pixelCanvas.setPointerCapture(event.pointerId);
      paintAtEvent(event);
    });
    pixelCanvas.addEventListener("pointermove", function (event) {
      if (!paintState.active || !(event.buttons & 1)) {
        return;
      }
      paintAtEvent(event);
    });
    ["pointerup", "pointercancel", "pointerleave"].forEach(function (eventName) {
      pixelCanvas.addEventListener(eventName, function () {
        if (!paintState.active) {
          return;
        }
        paintState.active = false;
        paintState.lastKey = "";
        queuePatternRefresh(0);
      });
    });
  }

  function syncControlsFromState() {
    els.colsInput.value = String(state.cols);
    els.rowsInput.value = String(state.rows);
    els.lockAspect.checked = state.lockAspect;
    els.maxColorsInput.value = String(state.maxColors);
    els.boardSizeInput.value = String(state.boardCells);
    els.ditherToggle.checked = state.dither;
    els.gridToggle.checked = state.showGrid;
    els.subjectToggle.checked = state.autoSubject;
  }

  function handleImageUpload(event) {
    var file = event.target.files && event.target.files[0];
    if (!file) {
      return;
    }
    var reader = new FileReader();
    reader.onload = function (loadEvent) {
      var image = new Image();
      image.onload = function () {
        state.sourceImage = image;
        state.sourceFileName = file.name;
        state.sourceAspect = image.width / image.height;
        invalidateAnalysisCache();
        els.sourcePreviewImage.src = String(loadEvent.target.result);
        els.sourcePreviewImage.style.display = "block";
        els.sourcePlaceholder.style.display = "none";
        els.sourceMeta.textContent = image.width + " × " + image.height + " / " + file.name;
        syncRowsByAspect();
        generatePattern();
      };
      image.src = String(loadEvent.target.result);
    };
    reader.readAsDataURL(file);
  }

  function syncRowsByAspect() {
    var cols = clampInt(els.colsInput.value, 8, 256, state.cols);
    var rows = Math.max(8, Math.min(256, Math.round(cols / state.sourceAspect)));
    els.rowsInput.value = String(rows);
  }

  function getSelectedPalette() {
    return paletteIndex[state.selectedPaletteId] || marketData.palettes[0];
  }

  function invalidateAnalysisCache() {
    state.imageAnalysis = null;
    state.analysisKey = "";
  }

  function getAnalysisCacheKey() {
    if (!state.sourceImage) {
      return "";
    }
    return [
      state.sourceImage.width,
      state.sourceImage.height,
      state.sourceFileName,
      state.autoSubject ? "subject-on" : "subject-off",
    ].join(":");
  }

  function getImageAnalysis() {
    if (!state.sourceImage) {
      return null;
    }
    var key = getAnalysisCacheKey();
    if (state.imageAnalysis && state.analysisKey === key) {
      return state.imageAnalysis;
    }
    state.imageAnalysis = buildImageAnalysis(state.sourceImage, state.autoSubject);
    state.analysisKey = key;
    return state.imageAnalysis;
  }

  function buildImageAnalysis(image, autoSubject) {
    var maxDimension = 256;
    var scale = Math.min(1, maxDimension / Math.max(image.width, image.height));
    var width = Math.max(16, Math.round(image.width * scale));
    var height = Math.max(16, Math.round(image.height * scale));
    var canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    var imageData = ctx.getImageData(0, 0, width, height).data;

    var alphaMask = buildAlphaForegroundMask(imageData);
    var alphaBounds = getMaskBounds(alphaMask, width, height);
    if (alphaBounds && hasMeaningfulTransparency(imageData, alphaMask, width, height)) {
      return {
        width: width,
        height: height,
        maskMode: "alpha",
        maskCanvas: createMaskCanvas(alphaMask, width, height),
      };
    }

    if (autoSubject) {
      var subjectMask = detectForegroundMaskFromBackground(imageData, width, height);
      var subjectBounds = getMaskBounds(subjectMask, width, height);
      if (subjectBounds) {
        return {
          width: width,
          height: height,
          maskMode: "subject",
          maskCanvas: createMaskCanvas(subjectMask, width, height),
        };
      }
    }

    return {
      width: width,
      height: height,
      maskMode: "full",
      maskCanvas: null,
    };
  }

  function hasMeaningfulTransparency(imageData, alphaMask, width, height) {
    var total = width * height;
    var transparentCount = 0;
    var borderTransparent = 0;
    var borderCount = 0;
    for (var i = 0; i < total; i += 1) {
      if (!alphaMask[i]) {
        transparentCount += 1;
      }
    }
    for (var x = 0; x < width; x += 1) {
      borderCount += 2;
      if (!alphaMask[x]) {
        borderTransparent += 1;
      }
      if (!alphaMask[(height - 1) * width + x]) {
        borderTransparent += 1;
      }
    }
    for (var y = 1; y < height - 1; y += 1) {
      borderCount += 2;
      if (!alphaMask[y * width]) {
        borderTransparent += 1;
      }
      if (!alphaMask[y * width + (width - 1)]) {
        borderTransparent += 1;
      }
    }
    return transparentCount > total * 0.002 || borderTransparent > borderCount * 0.04;
  }

  function buildAlphaForegroundMask(imageData) {
    var total = imageData.length / 4;
    var mask = new Uint8Array(total);
    for (var i = 0; i < total; i += 1) {
      mask[i] = imageData[i * 4 + 3] >= ALPHA_THRESHOLD ? 1 : 0;
    }
    return mask;
  }

  function detectForegroundMaskFromBackground(imageData, width, height) {
    var borderPixels = [];
    var borderIndexes = [];
    for (var x = 0; x < width; x += 1) {
      borderIndexes.push(x);
      borderIndexes.push((height - 1) * width + x);
    }
    for (var y = 1; y < height - 1; y += 1) {
      borderIndexes.push(y * width);
      borderIndexes.push(y * width + (width - 1));
    }

    borderIndexes.forEach(function (index) {
      borderPixels.push(readPixel(imageData, index));
    });

    var background = {
      r: median(
        borderPixels.map(function (pixel) {
          return pixel.r;
        })
      ),
      g: median(
        borderPixels.map(function (pixel) {
          return pixel.g;
        })
      ),
      b: median(
        borderPixels.map(function (pixel) {
          return pixel.b;
        })
      ),
    };

    var borderDistances = borderPixels.map(function (pixel) {
      return weightedColorDistance(pixel, background);
    });
    var baseNoise = median(borderDistances);
    var spread = median(
      borderDistances.map(function (distance) {
        return Math.abs(distance - baseNoise);
      })
    );
    var threshold = clamp(baseNoise + spread * 4 + 14, 18, 110);

    var total = width * height;
    var backgroundLike = new Uint8Array(total);
    for (var index = 0; index < total; index += 1) {
      var pixel = readPixel(imageData, index);
      if (pixel.a < ALPHA_THRESHOLD) {
        backgroundLike[index] = 1;
        continue;
      }
      backgroundLike[index] = weightedColorDistance(pixel, background) <= threshold ? 1 : 0;
    }

    var backgroundReachable = floodFillBackground(backgroundLike, width, height);
    var foreground = new Uint8Array(total);
    var foregroundCount = 0;
    for (var i = 0; i < total; i += 1) {
      if (!backgroundReachable[i]) {
        foreground[i] = 1;
        foregroundCount += 1;
      }
    }

    if (foregroundCount < total * 0.03 || foregroundCount > total * 0.96) {
      return null;
    }

    var refined = keepSignificantComponents(foreground, width, height);
    if (!refined) {
      return null;
    }

    var bounds = getMaskBounds(refined, width, height);
    if (!bounds) {
      return null;
    }

    if (
      bounds.x === 0 &&
      bounds.y === 0 &&
      bounds.width === width &&
      bounds.height === height &&
      foregroundCount > total * 0.9
    ) {
      return null;
    }

    return refined;
  }

  function floodFillBackground(backgroundLike, width, height) {
    var total = width * height;
    var visited = new Uint8Array(total);
    var queue = new Int32Array(total);
    var head = 0;
    var tail = 0;

    function enqueue(index) {
      if (!backgroundLike[index] || visited[index]) {
        return;
      }
      visited[index] = 1;
      queue[tail] = index;
      tail += 1;
    }

    for (var x = 0; x < width; x += 1) {
      enqueue(x);
      enqueue((height - 1) * width + x);
    }
    for (var y = 1; y < height - 1; y += 1) {
      enqueue(y * width);
      enqueue(y * width + (width - 1));
    }

    while (head < tail) {
      var index = queue[head];
      head += 1;
      var px = index % width;
      var py = Math.floor(index / width);

      if (px > 0) {
        enqueue(index - 1);
      }
      if (px < width - 1) {
        enqueue(index + 1);
      }
      if (py > 0) {
        enqueue(index - width);
      }
      if (py < height - 1) {
        enqueue(index + width);
      }
    }

    return visited;
  }

  function keepSignificantComponents(mask, width, height) {
    var total = width * height;
    var visited = new Uint8Array(total);
    var components = [];

    for (var start = 0; start < total; start += 1) {
      if (!mask[start] || visited[start]) {
        continue;
      }
      var queue = [start];
      var pixels = [];
      visited[start] = 1;

      while (queue.length) {
        var index = queue.pop();
        pixels.push(index);
        var px = index % width;
        var py = Math.floor(index / width);

        if (px > 0) {
          visitNeighbor(index - 1);
        }
        if (px < width - 1) {
          visitNeighbor(index + 1);
        }
        if (py > 0) {
          visitNeighbor(index - width);
        }
        if (py < height - 1) {
          visitNeighbor(index + width);
        }
      }

      components.push({
        area: pixels.length,
        pixels: pixels,
      });
    }

    if (!components.length) {
      return null;
    }

    components.sort(function (left, right) {
      return right.area - left.area;
    });
    var largestArea = components[0].area;
    var minKeepArea = Math.max(24, Math.floor(total * 0.0025), Math.floor(largestArea * 0.08));
    var refined = new Uint8Array(total);

    components.forEach(function (component, index) {
      if (component.area < minKeepArea && index !== 0) {
        return;
      }
      component.pixels.forEach(function (pixelIndex) {
        refined[pixelIndex] = 1;
      });
    });

    return refined;

    function visitNeighbor(index) {
      if (!mask[index] || visited[index]) {
        return;
      }
      visited[index] = 1;
      queue.push(index);
    }
  }

  function getMaskBounds(mask, width, height) {
    if (!mask) {
      return null;
    }
    var minX = width;
    var minY = height;
    var maxX = -1;
    var maxY = -1;

    for (var y = 0; y < height; y += 1) {
      for (var x = 0; x < width; x += 1) {
        if (!mask[y * width + x]) {
          continue;
        }
        if (x < minX) {
          minX = x;
        }
        if (y < minY) {
          minY = y;
        }
        if (x > maxX) {
          maxX = x;
        }
        if (y > maxY) {
          maxY = y;
        }
      }
    }

    if (maxX < minX || maxY < minY) {
      return null;
    }

    return {
      x: minX,
      y: minY,
      width: maxX - minX + 1,
      height: maxY - minY + 1,
    };
  }

  function expandBounds(bounds, width, height, padding) {
    var x = Math.max(0, bounds.x - padding);
    var y = Math.max(0, bounds.y - padding);
    var maxX = Math.min(width - 1, bounds.x + bounds.width - 1 + padding);
    var maxY = Math.min(height - 1, bounds.y + bounds.height - 1 + padding);
    return {
      x: x,
      y: y,
      width: maxX - x + 1,
      height: maxY - y + 1,
    };
  }

  function createMaskCanvas(mask, width, height) {
    var canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    var ctx = canvas.getContext("2d", { willReadFrequently: true });
    var imageData = ctx.createImageData(width, height);
    for (var i = 0; i < mask.length; i += 1) {
      var offset = i * 4;
      imageData.data[offset] = 255;
      imageData.data[offset + 1] = 255;
      imageData.data[offset + 2] = 255;
      imageData.data[offset + 3] = mask[i] ? 255 : 0;
    }
    ctx.putImageData(imageData, 0, 0);
    return canvas;
  }

  function generatePattern() {
    if (!state.sourceImage) {
      window.alert("请先上传图片。");
      return;
    }

    var palette = getSelectedPalette();
    var analysis = getImageAnalysis();
    var cols = clampInt(els.colsInput.value, 8, 256, 64);
    var rows = clampInt(els.rowsInput.value, 8, 256, 64);

    if (els.lockAspect.checked) {
      rows = Math.max(8, Math.min(256, Math.round(cols / state.sourceAspect)));
      els.rowsInput.value = String(rows);
    }

    state.cols = cols;
    state.rows = rows;
    state.lockAspect = els.lockAspect.checked;
    state.maxColors = clampInt(els.maxColorsInput.value, 2, 64, 18);
    state.boardCells = clampInt(els.boardSizeInput.value, 8, 128, palette.boardCells || 29);
    state.dither = els.ditherToggle.checked;
    state.showGrid = els.gridToggle.checked;
    state.autoSubject = els.subjectToggle.checked;
    state.subjectDetectionMode = analysis ? analysis.maskMode : "full";

    var sampledPixels = sampleImage(state.sourceImage, cols, rows, analysis);
    var workingPalette = selectWorkingPalette(sampledPixels, palette.colors, state.maxColors);
    state.grid = state.dither
      ? ditherPixels(sampledPixels, cols, rows, workingPalette)
      : mapPixelsToPalette(sampledPixels, workingPalette);

    if (!countActiveCells(state.grid)) {
      clearPattern();
      updateSourceMeta(analysis);
      window.alert("没有识别到可用主体，建议关闭“自动识别主体”后重试。");
      return;
    }

    state.gridWidth = cols;
    state.gridHeight = rows;

    if (
      state.selectedColorId !== EMPTY_CELL_ID &&
      (!state.selectedColorId || !palette.colorMap[state.selectedColorId])
    ) {
      state.selectedColorId = workingPalette[0] ? workingPalette[0].id : palette.colors[0].id;
    }

    renderPaletteMeta();
    renderSelectedColorCard();
    renderPaletteSwatches();
    updateSourceMeta(analysis);
    renderPixelCanvas();
    renderPatternOutputs();
  }

  function sampleImage(image, cols, rows, analysis) {
    var colorCanvas = document.createElement("canvas");
    colorCanvas.width = cols;
    colorCanvas.height = rows;
    var colorCtx = colorCanvas.getContext("2d", { willReadFrequently: true });
    colorCtx.clearRect(0, 0, cols, rows);
    colorCtx.drawImage(image, 0, 0, image.width, image.height, 0, 0, cols, rows);
    var colorData = colorCtx.getImageData(0, 0, cols, rows).data;

    var maskData = null;
    if (analysis && analysis.maskCanvas) {
      var maskCanvas = document.createElement("canvas");
      maskCanvas.width = cols;
      maskCanvas.height = rows;
      var maskCtx = maskCanvas.getContext("2d", { willReadFrequently: true });
      maskCtx.clearRect(0, 0, cols, rows);
      maskCtx.drawImage(analysis.maskCanvas, 0, 0, analysis.width, analysis.height, 0, 0, cols, rows);
      maskData = maskCtx.getImageData(0, 0, cols, rows).data;
    }

    var pixels = [];
    for (var i = 0; i < colorData.length; i += 4) {
      var alpha = colorData[i + 3];
      if (maskData) {
        alpha = Math.min(alpha, maskData[i + 3]);
      }
      if (alpha < ALPHA_THRESHOLD) {
        pixels.push({ r: 0, g: 0, b: 0, a: 0 });
        continue;
      }
      pixels.push({
        r: colorData[i],
        g: colorData[i + 1],
        b: colorData[i + 2],
        a: alpha,
      });
    }
    return pixels;
  }

  function selectWorkingPalette(pixels, paletteColors, maxColors) {
    var visiblePixels = pixels.filter(function (pixel) {
      return pixel.a >= ALPHA_THRESHOLD;
    });
    if (!visiblePixels.length) {
      return paletteColors.slice(0, Math.min(maxColors, paletteColors.length));
    }
    if (maxColors >= paletteColors.length) {
      return paletteColors.slice();
    }

    var counts = {};
    visiblePixels.forEach(function (pixel) {
      var best = findClosestColor(pixel, paletteColors);
      counts[best.id] = (counts[best.id] || 0) + 1;
    });

    return paletteColors
      .slice()
      .sort(function (left, right) {
        return (counts[right.id] || 0) - (counts[left.id] || 0);
      })
      .slice(0, maxColors);
  }

  function ditherPixels(pixels, cols, rows, paletteColors) {
    var buffer = pixels.map(function (pixel) {
      return { r: pixel.r, g: pixel.g, b: pixel.b, a: pixel.a };
    });
    var result = new Array(buffer.length);
    var diffusion = [
      { x: 1, y: 0, factor: 7 / 16 },
      { x: -1, y: 1, factor: 3 / 16 },
      { x: 0, y: 1, factor: 5 / 16 },
      { x: 1, y: 1, factor: 1 / 16 },
    ];

    for (var y = 0; y < rows; y += 1) {
      for (var x = 0; x < cols; x += 1) {
        var index = y * cols + x;
        var current = buffer[index];
        if (current.a < ALPHA_THRESHOLD) {
          result[index] = null;
          continue;
        }

        var closest = findClosestColor(current, paletteColors);
        result[index] = closest.id;
        var errorR = current.r - closest.rgb.r;
        var errorG = current.g - closest.rgb.g;
        var errorB = current.b - closest.rgb.b;

        diffusion.forEach(function (item) {
          var nextX = x + item.x;
          var nextY = y + item.y;
          if (nextX < 0 || nextX >= cols || nextY < 0 || nextY >= rows) {
            return;
          }
          var nextIndex = nextY * cols + nextX;
          if (buffer[nextIndex].a < ALPHA_THRESHOLD) {
            return;
          }
          buffer[nextIndex].r = clamp(buffer[nextIndex].r + errorR * item.factor, 0, 255);
          buffer[nextIndex].g = clamp(buffer[nextIndex].g + errorG * item.factor, 0, 255);
          buffer[nextIndex].b = clamp(buffer[nextIndex].b + errorB * item.factor, 0, 255);
        });
      }
    }

    return result;
  }

  function mapPixelsToPalette(pixels, paletteColors) {
    return pixels.map(function (pixel) {
      if (pixel.a < ALPHA_THRESHOLD) {
        return null;
      }
      return findClosestColor(pixel, paletteColors).id;
    });
  }

  function findClosestColor(pixel, paletteColors) {
    var winner = paletteColors[0];
    var winnerDistance = Number.POSITIVE_INFINITY;

    paletteColors.forEach(function (swatch) {
      var distance = weightedColorDistance(pixel, swatch.rgb);
      if (distance < winnerDistance) {
        winnerDistance = distance;
        winner = swatch;
      }
    });

    return winner;
  }

  function updateSourceMeta(analysis) {
    if (!state.sourceImage) {
      els.sourceMeta.textContent = "未上传";
      return;
    }
    els.sourceMeta.textContent =
      state.sourceImage.width +
      " × " +
      state.sourceImage.height +
      " / " +
      state.sourceFileName +
      " / " +
      getDetectionModeLabel(analysis ? analysis.maskMode : "full") +
      " / 保持原图比例";
  }

  function renderPaletteMeta() {
    var palette = getSelectedPalette();
    els.paletteMeta.textContent =
      palette.brand + " / " + palette.series + " / " + palette.colors.length + " 色预设";
  }

  function renderSelectedColorCard() {
    var palette = getSelectedPalette();
    if (state.selectedColorId === EMPTY_CELL_ID) {
      els.selectedColorCard.innerHTML =
        '<div class="selected-color-top">' +
        '<span class="selected-swatch" style="' +
        makeTransparentSwatchStyle() +
        '"></span>' +
        '<div class="selected-color-copy"><strong>透明 / 空白</strong><span>不放拼豆，不计入豆数</span></div>' +
        "</div>" +
        '<div class="selected-color-foot">适合手动擦除背景或保留图案中的镂空区域。</div>';
      return;
    }

    var color = palette.colorMap[state.selectedColorId] || palette.colors[0];
    if (!color) {
      els.selectedColorCard.innerHTML = '<div class="muted">当前调色盘暂无颜色。</div>';
      return;
    }

    state.selectedColorId = color.id;
    els.selectedColorCard.innerHTML =
      '<div class="selected-color-top">' +
      '<span class="selected-swatch" style="background:' +
      color.hex +
      ';"></span>' +
      '<div class="selected-color-copy">' +
      "<strong>" +
      escapeHtml(color.name) +
      "</strong>" +
      "<span>" +
      escapeHtml(color.code) +
      " / " +
      color.hex.toUpperCase() +
      "</span>" +
      "</div>" +
      "</div>" +
      '<div class="selected-color-foot">' +
      escapeHtml(palette.previewNote || "") +
      "</div>";
  }

  function renderPaletteSwatches() {
    var palette = getSelectedPalette();
    var transparentActive = state.selectedColorId === EMPTY_CELL_ID ? " active" : "";
    var transparentButton =
      '<button class="swatch-btn' +
      transparentActive +
      '" type="button" data-color-id="' +
      EMPTY_CELL_ID +
      '">' +
      '<span class="swatch-chip" style="' +
      makeTransparentSwatchStyle() +
      '"></span>' +
      '<span class="swatch-copy"><strong>EMPTY</strong><span>透明 / 空白</span></span></button>';

    els.paletteSwatches.innerHTML =
      transparentButton +
      palette.colors
        .map(function (color) {
          var active = color.id === state.selectedColorId ? " active" : "";
          return (
            '<button class="swatch-btn' +
            active +
            '" type="button" data-color-id="' +
            escapeHtml(color.id) +
            '">' +
            '<span class="swatch-chip" style="background:' +
            color.hex +
            ';"></span>' +
            '<span class="swatch-copy"><strong>' +
            escapeHtml(color.code) +
            '</strong><span title="' +
            escapeHtml(color.name) +
            '">' +
            escapeHtml(color.name) +
            "</span></span></button>"
          );
        })
        .join("");

    els.paletteSwatches.querySelectorAll("[data-color-id]").forEach(function (button) {
      button.addEventListener("click", function () {
        state.selectedColorId = button.getAttribute("data-color-id");
        renderSelectedColorCard();
        renderPaletteSwatches();
      });
    });
  }

  function renderMarketOverview() {
    els.marketOverview.innerHTML = marketData.marketNotes
      .map(function (note) {
        return (
          '<article class="market-card"><strong>' +
          escapeHtml(note.title) +
          "</strong><span>" +
          escapeHtml(note.body) +
          "</span></article>"
        );
      })
      .join("");
  }

  function renderPixelCanvas() {
    if (!state.grid.length) {
      drawEmptyCanvas(els.pixelCanvas, "像素编辑区", "上传图片后点击“生成像素图”");
      return;
    }

    var palette = getSelectedPalette();
    var size = fitCellSize(state.gridWidth, state.gridHeight, 860, 12, 26);
    var canvas = els.pixelCanvas;
    var width = state.gridWidth * size;
    var height = state.gridHeight * size;
    canvas.width = width;
    canvas.height = height;

    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, width, height);

    for (var y = 0; y < state.gridHeight; y += 1) {
      for (var x = 0; x < state.gridWidth; x += 1) {
        var colorId = state.grid[y * state.gridWidth + x];
        var swatch = colorId ? palette.colorMap[colorId] : null;
        if (swatch) {
          ctx.fillStyle = swatch.hex;
          ctx.fillRect(x * size, y * size, size, size);
        } else {
          drawTransparentCell(ctx, x * size, y * size, size);
        }
        if (state.showGrid) {
          ctx.strokeStyle = "rgba(0, 0, 0, 0.08)";
          ctx.strokeRect(x * size + 0.5, y * size + 0.5, size, size);
        }
      }
    }
  }

  function drawTransparentCell(ctx, x, y, size) {
    ctx.fillStyle = "#f1ebdf";
    ctx.fillRect(x, y, size, size);
    ctx.strokeStyle = "rgba(111, 101, 93, 0.18)";
    ctx.beginPath();
    ctx.moveTo(x + 2, y + 2);
    ctx.lineTo(x + size - 2, y + size - 2);
    ctx.moveTo(x + size - 2, y + 2);
    ctx.lineTo(x + 2, y + size - 2);
    ctx.stroke();
  }

  function renderPatternOutputs() {
    renderEditorSummary();
    renderUsageList();
    renderPatternSheet();
  }

  function renderEditorSummary() {
    var palette = getSelectedPalette();
    if (!state.grid.length) {
      els.editorSummary.innerHTML = "";
      return;
    }
    var usage = getUsageStats();
    var gridStats = getGridStats();
    var sizeCm = {
      width: ((state.gridWidth * palette.diameterMm) / 10).toFixed(1),
      height: ((state.gridHeight * palette.diameterMm) / 10).toFixed(1),
    };
    var boardCount = Math.ceil(state.gridWidth / state.boardCells) * Math.ceil(state.gridHeight / state.boardCells);
    if (els.heroBeadCount) {
      els.heroBeadCount.textContent = String(gridStats.activeCount);
    }
    if (els.heroBeadMeta) {
      els.heroBeadMeta.textContent = getDetectionModeLabel(state.subjectDetectionMode) + " / " + usage.length + " 种颜色";
    }

    els.editorSummary.innerHTML = [
      summaryCard("实际豆数", String(gridStats.activeCount)),
      summaryCard("透明格数", String(gridStats.transparentCount)),
      summaryCard("已用颜色", String(usage.length)),
      summaryCard("成品尺寸", sizeCm.width + " × " + sizeCm.height + " cm"),
      summaryCard("拼豆板", String(boardCount) + " 块"),
      summaryCard("主体识别", getDetectionModeLabel(state.subjectDetectionMode)),
    ].join("");
  }

  function renderUsageList() {
    var usage = getUsageStats();
    var total = countActiveCells(state.grid);
    if (els.usageMeta) {
      els.usageMeta.textContent = usage.length + " 种";
    }
    if (!els.usageList) {
      return;
    }
    if (!usage.length) {
      els.usageList.innerHTML = '<div class="usage-empty">生成图案后，这里会显示颜色明细与占比。</div>';
      return;
    }

    els.usageList.innerHTML = usage
      .map(function (item) {
        var percent = total ? ((item.count / total) * 100).toFixed(1) : "0.0";
        return (
          '<article class="usage-item">' +
          '<span class="usage-swatch" style="background:' +
          item.color.hex +
          ';"></span>' +
          '<div class="usage-copy">' +
          '<strong>' +
          escapeHtml(item.color.code) +
          " · " +
          escapeHtml(item.color.name) +
          "</strong>" +
          "<span>" +
          escapeHtml(getSelectedPalette().brand) +
          " / " +
          escapeHtml(getSelectedPalette().series) +
          "</span>" +
          "</div>" +
          '<div class="usage-metrics">' +
          "<strong>" +
          item.count +
          "</strong>" +
          "<span>" +
          percent +
          "%</span>" +
          "</div>" +
          "</article>"
        );
      })
      .join("");
  }

  function renderPatternSheet() {
    if (!state.grid.length) {
      drawEmptyCanvas(els.patternCanvas, "拼豆图纸", "图纸会在生成后显示在这里");
      return;
    }

    var palette = getSelectedPalette();
    var usage = getUsageStats();
    var gridStats = getGridStats();
    var boardCount = Math.ceil(state.gridWidth / state.boardCells) * Math.ceil(state.gridHeight / state.boardCells);
    var sizeCm = {
      width: ((state.gridWidth * palette.diameterMm) / 10).toFixed(1),
      height: ((state.gridHeight * palette.diameterMm) / 10).toFixed(1),
    };

    var canvas = els.patternCanvas;
    var padding = 36;
    var headerHeight = 124;
    var axisPad = 26;
    var legendCols = usage.length > 12 ? 3 : usage.length > 6 ? 2 : 1;
    var legendItemHeight = 28;
    var legendColumnWidth = 220;
    var legendRows = Math.max(1, Math.ceil(Math.max(usage.length, 1) / legendCols));
    var cellSize = fitCellSize(state.gridWidth, state.gridHeight, 940, 12, 24);
    var gridWidth = state.gridWidth * cellSize;
    var gridHeight = state.gridHeight * cellSize;
    var contentWidth = Math.max(gridWidth + axisPad, legendCols * legendColumnWidth);
    var canvasWidth = padding * 2 + contentWidth;
    var canvasHeight = padding * 2 + headerHeight + axisPad + gridHeight + 28 + Math.max(legendRows * legendItemHeight, 42);
    canvas.width = canvasWidth;
    canvas.height = canvasHeight;

    var ctx = canvas.getContext("2d");
    ctx.clearRect(0, 0, canvasWidth, canvasHeight);
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(0, 0, canvasWidth, canvasHeight);

    ctx.fillStyle = "#2b241f";
    ctx.font = "700 30px Trebuchet MS";
    ctx.fillText("拼豆图纸", padding, padding + 8);

    ctx.font = "16px Trebuchet MS";
    ctx.fillStyle = "#6f655d";
    ctx.fillText(
      palette.brand + " / " + palette.series + " / " + state.gridWidth + " × " + state.gridHeight + " 格",
      padding,
      padding + 38
    );
    ctx.fillText(
      "成品尺寸约 " +
        sizeCm.width +
        " × " +
        sizeCm.height +
        " cm  ·  实际豆数 " +
        gridStats.activeCount +
        "  ·  透明格 " +
        gridStats.transparentCount,
      padding,
      padding + 64
    );
    ctx.fillText(
      "主体识别：" +
        getDetectionModeLabel(state.subjectDetectionMode) +
        "  ·  预计板件 " +
        boardCount +
        " 块",
      padding,
      padding + 88
    );
    ctx.fillText(
      "色号体系：" + palette.codeSystem + "  ·  预览色为近似屏幕值",
      padding,
      padding + 112
    );

    var gridX = padding + axisPad;
    var gridY = padding + headerHeight + axisPad;

    drawAxisLabels(ctx, gridX, gridY, cellSize, state.gridWidth, state.gridHeight);
    drawPatternGrid(ctx, gridX, gridY, cellSize, palette);
    drawLegend(ctx, padding, gridY + gridHeight + 28, legendCols, legendItemHeight, legendColumnWidth, usage);
  }

  function drawPatternGrid(ctx, startX, startY, cellSize, palette) {
    var boardEvery = state.boardCells;
    var codeFontSize = Math.max(8, Math.min(12, Math.floor(cellSize * 0.48)));

    for (var y = 0; y < state.gridHeight; y += 1) {
      for (var x = 0; x < state.gridWidth; x += 1) {
        var colorId = state.grid[y * state.gridWidth + x];
        var swatch = colorId ? palette.colorMap[colorId] : null;
        var xPos = startX + x * cellSize;
        var yPos = startY + y * cellSize;

        if (swatch) {
          ctx.fillStyle = swatch.hex;
          ctx.fillRect(xPos, yPos, cellSize, cellSize);
        } else {
          drawTransparentCell(ctx, xPos, yPos, cellSize);
        }

        ctx.strokeStyle =
          (x + 1) % boardEvery === 0 || (y + 1) % boardEvery === 0
            ? "rgba(43, 36, 31, 0.35)"
            : "rgba(43, 36, 31, 0.14)";
        ctx.lineWidth = (x + 1) % boardEvery === 0 || (y + 1) % boardEvery === 0 ? 1.6 : 1;
        ctx.strokeRect(xPos + 0.5, yPos + 0.5, cellSize, cellSize);

        if (cellSize >= 18 && swatch) {
          ctx.fillStyle = getContrastColor(swatch.rgb);
          ctx.font = "600 " + codeFontSize + "px Trebuchet MS";
          ctx.textAlign = "center";
          ctx.textBaseline = "middle";
          ctx.fillText(shortCode(swatch.code), xPos + cellSize / 2, yPos + cellSize / 2 + 0.5);
        }
      }
    }
  }

  function drawAxisLabels(ctx, startX, startY, cellSize, cols, rows) {
    ctx.fillStyle = "#6f655d";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = "12px Trebuchet MS";

    for (var x = 0; x < cols; x += 1) {
      if ((x + 1) % 5 !== 0 && x !== 0) {
        continue;
      }
      ctx.fillText(String(x + 1), startX + x * cellSize + cellSize / 2, startY - 12);
    }

    ctx.textAlign = "right";
    for (var y = 0; y < rows; y += 1) {
      if ((y + 1) % 5 !== 0 && y !== 0) {
        continue;
      }
      ctx.fillText(String(y + 1), startX - 8, startY + y * cellSize + cellSize / 2);
    }
  }

  function drawLegend(ctx, startX, startY, columns, itemHeight, columnWidth, usage) {
    ctx.textAlign = "left";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#2b241f";
    ctx.font = "700 18px Trebuchet MS";
    ctx.fillText("材料清单", startX, startY);

    ctx.font = "14px Trebuchet MS";
    if (!usage.length) {
      ctx.fillStyle = "#6f655d";
      ctx.fillText("当前图纸没有可统计的拼豆颜色。", startX, startY + 24);
      return;
    }

    usage.forEach(function (item, index) {
      var column = index % columns;
      var row = Math.floor(index / columns);
      var x = startX + column * columnWidth;
      var y = startY + 22 + row * itemHeight;
      ctx.fillStyle = item.color.hex;
      ctx.fillRect(x, y - 9, 18, 18);
      ctx.strokeStyle = "rgba(0, 0, 0, 0.15)";
      ctx.strokeRect(x + 0.5, y - 8.5, 18, 18);
      ctx.fillStyle = "#2b241f";
      ctx.fillText(item.color.code + " " + item.color.name + " × " + item.count, x + 28, y);
    });
  }

  function getUsageStats() {
    var palette = getSelectedPalette();
    var counts = {};
    state.grid.forEach(function (colorId) {
      if (colorId == null) {
        return;
      }
      counts[colorId] = (counts[colorId] || 0) + 1;
    });

    return Object.keys(counts)
      .map(function (colorId) {
        return {
          color: palette.colorMap[colorId],
          count: counts[colorId],
        };
      })
      .filter(function (item) {
        return Boolean(item.color);
      })
      .sort(function (left, right) {
        return right.count - left.count;
      });
  }

  function getGridStats() {
    var activeCount = 0;
    state.grid.forEach(function (colorId) {
      if (colorId != null) {
        activeCount += 1;
      }
    });
    return {
      activeCount: activeCount,
      transparentCount: state.grid.length - activeCount,
    };
  }

  function countActiveCells(grid) {
    var activeCount = 0;
    grid.forEach(function (colorId) {
      if (colorId != null) {
        activeCount += 1;
      }
    });
    return activeCount;
  }

  function sampleColorFromEvent(event) {
    var position = getCanvasCellFromEvent(event);
    if (!position) {
      return;
    }
    var colorId = state.grid[position.index];
    state.selectedColorId = colorId == null ? EMPTY_CELL_ID : colorId;
    renderSelectedColorCard();
    renderPaletteSwatches();
  }

  function paintAtEvent(event) {
    var position = getCanvasCellFromEvent(event);
    if (!position || !state.selectedColorId) {
      return;
    }
    var key = position.x + ":" + position.y;
    if (paintState.lastKey === key) {
      return;
    }
    paintState.lastKey = key;

    var nextValue = state.selectedColorId === EMPTY_CELL_ID ? null : state.selectedColorId;
    if (state.grid[position.index] === nextValue) {
      return;
    }
    state.grid[position.index] = nextValue;
    renderPixelCanvas();
    queuePatternRefresh(120);
  }

  function getCanvasCellFromEvent(event) {
    if (!state.grid.length) {
      return null;
    }
    var rect = els.pixelCanvas.getBoundingClientRect();
    var scaleX = els.pixelCanvas.width / rect.width;
    var scaleY = els.pixelCanvas.height / rect.height;
    var canvasX = (event.clientX - rect.left) * scaleX;
    var canvasY = (event.clientY - rect.top) * scaleY;
    var cellSize = els.pixelCanvas.width / state.gridWidth;
    var x = Math.floor(canvasX / cellSize);
    var y = Math.floor(canvasY / cellSize);

    if (x < 0 || y < 0 || x >= state.gridWidth || y >= state.gridHeight) {
      return null;
    }

    return {
      x: x,
      y: y,
      index: y * state.gridWidth + x,
    };
  }

  function queuePatternRefresh(delay) {
    window.clearTimeout(paintState.refreshTimer);
    paintState.refreshTimer = window.setTimeout(renderPatternOutputs, delay);
  }

  function exportPatternSheet() {
    if (!state.grid.length) {
      window.alert("请先生成图纸。");
      return;
    }
    renderPatternSheet();
    var link = document.createElement("a");
    var baseName = stripFileExtension(state.sourceFileName || "pixelart-pattern");
    link.download = baseName + "-pattern.png";
    link.href = els.patternCanvas.toDataURL("image/png");
    link.click();
  }

  function clearPattern() {
    state.grid = [];
    state.gridWidth = 0;
    state.gridHeight = 0;
    state.subjectDetectionMode = "full";
    els.editorSummary.innerHTML = "";
    if (els.heroBeadCount) {
      els.heroBeadCount.textContent = "0";
    }
    if (els.heroBeadMeta) {
      els.heroBeadMeta.textContent = "等待生成";
    }
    if (els.usageMeta) {
      els.usageMeta.textContent = "0 种";
    }
    if (els.usageList) {
      els.usageList.innerHTML = '<div class="usage-empty">生成图案后，这里会显示颜色明细与占比。</div>';
    }
    drawEmptyCanvas(els.pixelCanvas, "像素编辑区", "上传图片后点击“生成像素图”");
    drawEmptyCanvas(els.patternCanvas, "拼豆图纸", "图纸会在生成后显示在这里");
  }

  function summaryCard(label, value) {
    return '<div class="summary-card"><strong>' + escapeHtml(label) + "</strong><span>" + escapeHtml(value) + "</span></div>";
  }

  function drawEmptyCanvas(canvas, title, subtitle) {
    var ctx = canvas.getContext("2d");
    canvas.width = canvas.width || 960;
    canvas.height = canvas.height || 540;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#fffdf7";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#b9ab9b";
    ctx.font = "700 28px Trebuchet MS";
    ctx.textAlign = "center";
    ctx.fillText(title, canvas.width / 2, canvas.height / 2 - 16);
    ctx.font = "16px Trebuchet MS";
    ctx.fillText(subtitle, canvas.width / 2, canvas.height / 2 + 18);
  }

  function shortCode(code) {
    return code.replace(/^.*?(\d{1,3})$/, "$1");
  }

  function stripFileExtension(fileName) {
    return fileName.replace(/\.[^.]+$/, "");
  }

  function getContrastColor(rgb) {
    var luma = (0.299 * rgb.r + 0.587 * rgb.g + 0.114 * rgb.b) / 255;
    return luma > 0.68 ? "#232527" : "#ffffff";
  }

  function fitCellSize(cols, rows, maxSize, minSize, preferredMax) {
    return Math.max(minSize, Math.min(preferredMax, Math.floor(maxSize / Math.max(cols, rows))));
  }

  function hexToRgb(hex) {
    var cleaned = hex.replace("#", "");
    return {
      r: parseInt(cleaned.slice(0, 2), 16),
      g: parseInt(cleaned.slice(2, 4), 16),
      b: parseInt(cleaned.slice(4, 6), 16),
    };
  }

  function escapeHtml(value) {
    return String(value)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function clamp(value, min, max) {
    return Math.min(max, Math.max(min, value));
  }

  function clampInt(value, min, max, fallback) {
    var parsed = Number.parseInt(String(value), 10);
    if (Number.isNaN(parsed)) {
      return fallback;
    }
    return Math.min(max, Math.max(min, parsed));
  }

  function getDetectionModeLabel(mode) {
    if (mode === "alpha") {
      return "透明通道裁切";
    }
    if (mode === "subject") {
      return "自动主体识别";
    }
    return "整图模式";
  }

  function makeTransparentSwatchStyle() {
    return (
      "background: repeating-linear-gradient(45deg, #f1ebdf 0px, #f1ebdf 8px, #fffaf2 8px, #fffaf2 16px);" +
      "border: 1px solid rgba(0, 0, 0, 0.12);"
    );
  }

  function median(values) {
    if (!values.length) {
      return 0;
    }
    var sorted = values.slice().sort(function (left, right) {
      return left - right;
    });
    var middle = Math.floor(sorted.length / 2);
    if (sorted.length % 2) {
      return sorted[middle];
    }
    return (sorted[middle - 1] + sorted[middle]) / 2;
  }

  function weightedColorDistance(left, right) {
    var dr = left.r - right.r;
    var dg = left.g - right.g;
    var db = left.b - right.b;
    return Math.sqrt(dr * dr * 0.299 + dg * dg * 0.587 + db * db * 0.114);
  }

  function readPixel(imageData, index) {
    var offset = index * 4;
    return {
      r: imageData[offset],
      g: imageData[offset + 1],
      b: imageData[offset + 2],
      a: imageData[offset + 3],
    };
  }

  init();
})();

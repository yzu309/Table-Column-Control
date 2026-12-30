// 版本号 2.9.9

"use strict";
var __defProp = Object.defineProperty;
var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
var __getOwnPropNames = Object.getOwnPropertyNames;
var __hasOwnProp = Object.prototype.hasOwnProperty;
var __export = (target, all) => {
  for (var name in all)
    __defProp(target, name, { get: all[name], enumerable: true });
};
var __copyProps = (to, from, except, desc) => {
  if (from && typeof from === "object" || typeof from === "function") {
    for (let key of __getOwnPropNames(from))
      if (!__hasOwnProp.call(to, key) && key !== except)
        __defProp(to, key, { get: () => from[key], enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable });
  }
  return to;
};
var __toCommonJS = (mod) => __copyProps(__defProp({}, "__esModule", { value: true }), mod);

// src/main.ts
var main_exports = {};
__export(main_exports, {
  default: () => TableColumnResizePlugin
});
module.exports = __toCommonJS(main_exports);
var import_obsidian2 = require("obsidian");

// src/types.ts
var DEFAULT_SETTINGS = {
  columnWidths: {},
  minColumnWidth: 50,
  debugMode: false,
  enableAutoFit: false,
  enableLightMode: false,
  lightModeThresholdWanChars: 30
};

// ===== 全局调试开关 =====
let debugMode = false;

// ===== 日志工具 =====
function dataLog(...args) {
  if (!debugMode) return;
  console.log("[TCR-DATA]", ...args);
}
function cacheLog(...args) {
  if (!debugMode) return;
  console.log("[TCR-CACHE]", ...args);
}
function securityLog(...args) {
  console.log("[TCR-SECURITY]", ...args);
}

// ===== 窗口身份判断 =====
function isMainWindowLeaf(plugin, leaf) {
  return leaf.getRoot() === plugin.app.workspace.rootSplit;
}

// ===== 工具函数 =====
function getCellText(cell) {
  const input = cell.querySelector("input, textarea");
  if (input) return input.value || "";
  return cell.textContent?.trim() || "";
}

// 表头是否处于可信状态。实时预览下单元格进入编辑态时，th 内会挂出编辑输入件，
// 或同时留着输入件与原文本节点使 textContent 变成自身重复两次。
// 这两种状态下读到的表头文本不是表格的真实标题，拿它算指纹会凭空多出一个身份。
function isHeaderTrustworthy(headerCells) {
  for (const cell of Array.from(headerCells)) {
    if (cell.querySelector("input, textarea")) return false;
    const t = (cell.textContent || "").trim();
    const half = Math.floor(t.length / 2);
    if (half > 0 && t.slice(0, half) === t.slice(half, half * 2)) return false;
  }
  return true;
}

// 轻量模式的指纹取源：可信就用当前读到的一份并记在表格元素上；
// 不可信就退回上一次记下的完整指纹；一次都没记过返回 null，由调用方跳过本轮。
// 指纹始终是完整表头文本，不做任何截断或改写。
function stableFingerprintD(table, headerCells) {
  if (isHeaderTrustworthy(headerCells)) {
    const fpd = fingerprintD(headerCells);
    if (table) {
      try { table.setAttribute("data-tcr-fp", JSON.stringify(fpd)); } catch (e) { }
    }
    return fpd;
  }
  const cached = table ? table.getAttribute("data-tcr-fp") : null;
  if (cached) {
    try {
      const arr = JSON.parse(cached);
      if (Array.isArray(arr) && arr.length) return arr;
    } catch (e) { }
  }
  return null;
}

function fingerprintD(headerCells) {
  const arr = [];
  const rawTexts = [];
  headerCells.forEach((cell) => {
    const t = getCellText(cell);
    rawTexts.push(t);
    arr.push(t === "" ? null : t);
  });
  return arr;
}

function fingerprintB(fpd) {
  const processed = fpd.map(t => t === null ? null : t);
  const nonNull = processed.filter(t => t !== null);
  nonNull.sort();
  const nulls = processed.filter(t => t === null);
  const result = [...nonNull, ...nulls];
  dataLog("fingerprintB input fpd:", fpd, "output fpb:", result);
  return result;
}

// 去除常见 Markdown 标记。
// 用于两种模式转换时，让源码侧指纹（带标记）与 DOM 侧指纹（无标记）对齐。
// 处理顺序：先长后短，避免 ***text*** 被 ** ** 拆两次。
// 下划线和单星号使用前后约束，避免误伤 foo_bar、a * b * c 等常见场景。
function stripMarkdown(text) {
  if (!text) return text;
  let s = text;

  // 1. HTML 标签（含 <center>、<font color="...">、<br> 等）
  s = s.replace(/<[^>]*>/g, '');

  // 2. 图片 ![alt](url) → alt
  s = s.replace(/!\[([^\]]*)\]\([^)]*\)/g, '$1');

  // 3. 链接 [text](url) → text
  s = s.replace(/\[([^\]]*)\]\([^)]*\)/g, '$1');

  // 4. 三星号加粗斜体 ***text***
  s = s.replace(/\*\*\*(.+?)\*\*\*/gs, '$1');
  // 5. 三下划线加粗斜体 ___text___
  s = s.replace(/(?<!\w)___(.+?)___(?!\w)/gs, '$1');

  // 6. 双星号加粗 **text**
  s = s.replace(/\*\*(.+?)\*\*/gs, '$1');
  // 7. 双下划线加粗 __text__
  s = s.replace(/(?<!\w)__(.+?)__(?!\w)/gs, '$1');

  // 8. 单星号斜体 *text*（排除 a * b * c 这类）
  s = s.replace(/(?<![\w*])\*(?!\s)([^*\n]+?)(?<!\s)\*(?![\w*])/g, '$1');
  // 9. 单下划线斜体 _text_（排除 foo_bar、get_user_name 这类）
  s = s.replace(/(?<![\w])_(?!\s)([^_\n]+?)(?<!\s)_(?![\w])/g, '$1');

  // 10. 删除线 ~~text~~
  s = s.replace(/~~(.+?)~~/gs, '$1');

  // 11. 高亮 ==text==
  s = s.replace(/==(.+?)==/gs, '$1');

  // 12. 剧透 ||text||
  s = s.replace(/\|\|(.+?)\|\|/gs, '$1');

  // 13. 行内代码 `text`
  s = s.replace(/`([^`]+?)`/g, '$1');

  // 14. 去首尾空白
  s = s.trim();

  return s;
}

// 指纹E：指纹B 去除 Markdown 标记后，再走一次 fingerprintB 排序。
// 用途：仅在常规模式 ↔ 轻量模式的转换过程中作为桥梁使用。
function fingerprintE(fpb) {
  const stripped = fpb.map(t => {
    if (t === null) return null;
    const s = stripMarkdown(t);
    return s === '' ? null : s;
  });
  return fingerprintB(stripped);
}

// ===== 跨文件列宽借用 =====
// 表格被复制到另一个文件后，本文件没有任何记录（序号键与轻量键都查不到），原本只能按默认宽度新建。
// 这里加一层借用：按「最近打开过的文件」依次去查同一种表的列宽，查到就用。
// 实现只维护一个访问栈，不搬数据、不建缓存、不排序：栈里存的是文件路径，借用时拿路径当指针，
// 现场到那个文件的记录里按完整指纹比对。轻量模式的 tables 键本身就是指纹E 的 JSON，直接命中一次取值；
// 常规模式键是序号，遍历该文件那几张表即可。只有切换文件才动栈，扫描循环里一次比较就返回。
// 两条硬约束：指纹一律完整比对，不许截断或相似归一（见〈【必须通读】不可违反的底线〉）；
// 不在列宽扫描或数据同步路径上做任何重建。
const CROSS_FILE_BORROW_ENABLED = true;
const FILE_ACCESS_STACK_MAX = 50;

function crossFileEKey(fpb) {
  try { return JSON.stringify(fingerprintE(fpb)); } catch (e) { return null; }
}

function touchFileAccess(plugin, filePath) {
  if (!filePath || !plugin.fileAccessStack) return;
  const stack = plugin.fileAccessStack;
  if (stack[0] === filePath) return;
  // 语义：切换一次文件压一格。A 之后开 B 再开 A，栈就是 A B A（自顶向下），
  // 不把底层的 A 翻到顶上，也不移除任何历史；只有与栈顶已经是同一个文件时才不重复压，
  // 因为那一格已经代表"当前在看它"，再压一遍纯属多余。
  // 文件关闭不出栈：关闭过的文件依然是刚才打开过的，从它里面复制的表格正该优先查它。
  stack.unshift(filePath);
  if (stack.length > FILE_ACCESS_STACK_MAX) stack.length = FILE_ACCESS_STACK_MAX;
}

// 从访问栈栈顶往下找：别的文件里同一种表、且列数对得上的那份列宽。
function borrowCrossFileWidths(plugin, fpb, filePath, colCount) {
  if (!CROSS_FILE_BORROW_ENABLED) return null;
  const key = crossFileEKey(fpb);
  if (!key) return null;
  const store = plugin.settings.columnWidths || {};
  const stack = plugin.fileAccessStack || [];
  for (const other of stack) {
    if (other === filePath) continue;
    const entry = store[other];
    if (!entry || !entry.tables) continue;
    let mem = entry.tables[key];
    if (!mem) {
      for (const k in entry.tables) {
        const cand = entry.tables[k];
        const candFpb = cand && Array.isArray(cand.fingerprintB) ? cand.fingerprintB : null;
        if (!candFpb) continue;
        if (crossFileEKey(candFpb) === key) { mem = cand; break; }
      }
    }
    if (!mem) continue;
    const colWidths = Array.isArray(mem.colWidths) ? mem.colWidths : [];
    if (colWidths.length !== colCount) continue;
    if (colWidths.some(w => !Number.isFinite(w) || w <= 1)) continue;
    if (!mem.widths || Object.keys(mem.widths).length === 0) continue;
    return { filePath: other, colWidths: colWidths.slice() };
  }
  return null;
}

function shortFingerprintC(fpb) {
  if (fpb.every(t => t === null)) return fpb;
  const fpc = fpb.filter(t => t !== null);
  dataLog("shortFingerprintC input fpb:", fpb, "output fpc:", fpc);
  return fpc;
}

function arraysEqual(a, b) {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i] !== b[i]) return false;
  }
  return true;
}

// 从源码字符串中提取标题行单元格（保留原始实现，供已注释的阅读模式使用）
function getTableHeaderCellsFromSource(content, separatorLineIndex) {
  const lines = content.split('\n');
  if (separatorLineIndex < 0 || separatorLineIndex >= lines.length) return [];

  const separatorLine = lines[separatorLineIndex];
  let sepPart = separatorLine;
  const pipeIdx = sepPart.indexOf('|');
  if (pipeIdx > 0) {
    sepPart = sepPart.slice(pipeIdx);
  }
  const sepCells = sepPart.split('|').map(c => c.trim());
  const sepStart = sepCells[0] === "" ? 1 : 0;
  const sepEnd = sepCells[sepCells.length - 1] === "" ? sepCells.length - 1 : sepCells.length;
  const colCount = Math.max(0, sepEnd - sepStart);

  if (separatorLineIndex <= 0) {
    return new Array(colCount).fill(null);
  }

  const headerLine = lines[separatorLineIndex - 1];
  if (!headerLine || headerLine.trim() === '') {
    return new Array(colCount).fill(null);
  }

  let cellPart = headerLine;
  const headerPipeIdx = cellPart.indexOf('|');
  if (headerPipeIdx > 0) {
    cellPart = cellPart.slice(headerPipeIdx);
  }
  const cells = cellPart.split('|').map(c => c.trim());
  const start = cells[0] === "" ? 1 : 0;
  const end = cells[cells.length - 1] === "" ? cells.length - 1 : cells.length;
  const headerCells = cells.slice(start, end);

  while (headerCells.length < colCount) headerCells.push(null);
  if (headerCells.length > colCount) headerCells.splice(colCount);

  return headerCells.map(t => t === "" ? null : t);
}

// 从 doc 中按行提取标题行单元格（优化版：避免整篇字符串 split）
// 只按行访问的最小 doc 适配器：源码扫描函数只用到 doc.lines 与 doc.line(n).text（n 从 1 起），
// 用它可以在不打开文件的情况下复用同一条扫描逻辑。
function makeDocLike(text) {
  const lines = String(text).split(/\r?\n/);
  return {
    lines: lines.length,
    length: String(text).length,
    line: (n) => ({ text: lines[n - 1] === undefined ? "" : lines[n - 1] }),
  };
}

function getTableHeaderCellsFromDoc(doc, separatorLineIndex) {
  if (separatorLineIndex < 0 || separatorLineIndex >= doc.lines) return [];

  const separatorLine = doc.line(separatorLineIndex + 1).text;
  let sepPart = separatorLine;
  const pipeIdx = sepPart.indexOf('|');
  if (pipeIdx > 0) {
    sepPart = sepPart.slice(pipeIdx);
  }
  const sepCells = sepPart.split('|').map(c => c.trim());
  const sepStart = sepCells[0] === "" ? 1 : 0;
  const sepEnd = sepCells[sepCells.length - 1] === "" ? sepCells.length - 1 : sepCells.length;
  const colCount = Math.max(0, sepEnd - sepStart);

  if (separatorLineIndex <= 0) {
    return new Array(colCount).fill(null);
  }

  const headerLine = doc.line(separatorLineIndex).text;
  if (!headerLine || headerLine.trim() === '') {
    return new Array(colCount).fill(null);
  }

  let cellPart = headerLine;
  const headerPipeIdx = cellPart.indexOf('|');
  if (headerPipeIdx > 0) {
    cellPart = cellPart.slice(headerPipeIdx);
  }
  const cells = cellPart.split('|').map(c => c.trim());
  const start = cells[0] === "" ? 1 : 0;
  const end = cells[cells.length - 1] === "" ? cells.length - 1 : cells.length;
  const headerCells = cells.slice(start, end);

  while (headerCells.length < colCount) headerCells.push(null);
  if (headerCells.length > colCount) headerCells.splice(colCount);

  return headerCells.map(t => t === "" ? null : t);
}

function rebuildColWidthsFromWidthsMap(fpd, widthsMap) {
  const newColWidths = [];
  const occurrenceCount = {};
  for (let i = 0; i < fpd.length; i++) {
    const title = fpd[i] === null ? "null" : fpd[i];
    const widthList = widthsMap[title] || [];
    const cnt = occurrenceCount[title] || 0;
    const width = cnt < widthList.length ? widthList[cnt] : 1;
    newColWidths.push(width);
    occurrenceCount[title] = cnt + 1;
  }
  return newColWidths;
}

function buildWidthsFromColWidths(fpd, colWidths) {
  const widths = {};
  for (let i = 0; i < fpd.length; i++) {
    const title = fpd[i] === null ? "null" : fpd[i];
    if (!widths[title]) widths[title] = [];
    widths[title].push(colWidths[i] || 1);
  }
  return widths;
}

function getFileCssClasses(plugin, filePath) {
  if (!filePath) return [];
  const cache = plugin.app.metadataCache.getCache(filePath);
  if (!cache?.frontmatter) return [];
  const cssclasses = cache.frontmatter.cssclasses;
  return Array.isArray(cssclasses) ? cssclasses : [];
}

function isDragLocked(plugin, filePath) {
  if (!filePath) return false;
  const cache = plugin.app.metadataCache.getCache(filePath);
  if (!cache) return false;
  const frontmatter = cache.frontmatter;
  if (!frontmatter) return false;
  if (frontmatter.table === 0 || frontmatter.table === "0") return true;
  if (frontmatter.table === 2 || frontmatter.table === "2") return true;
  const cssclasses = frontmatter.cssclasses;
  if (Array.isArray(cssclasses)) {
    if (cssclasses.includes("0") || cssclasses.includes("2")) return true;
  }
  return false;
}

function shouldAutoFit(plugin, filePath) {
  if (plugin.settings.enableAutoFit) return true;
  if (!filePath) return false;
  return getFileCssClasses(plugin, filePath).includes("1");
}

function isPluginFullyDisabled(plugin, filePath) {
  if (!filePath) return false;
  const cache = plugin.app.metadataCache.getCache(filePath);
  if (!cache) return false;
  const frontmatter = cache.frontmatter;
  if (!frontmatter) return false;
  const cssclasses = frontmatter.cssclasses || [];
  const hasZero = (frontmatter.table === 0 || frontmatter.table === "0") || cssclasses.includes("0");
  if (!hasZero) return false;
  const hasOne = cssclasses.includes("1");
  const hasTwo = (frontmatter.table === 2 || frontmatter.table === "2") || cssclasses.includes("2");
  if (hasOne || hasTwo) return false;
  return true;
}

// ===== 轻量模式相关工具函数 =====
function getLightModeThresholdChars(plugin) {
  const wan = plugin.settings.lightModeThresholdWanChars || 30;
  return wan * 10000;
}

function shouldBeLightMode(plugin, filePath, docLength) {
  if (plugin.settings.enableLightMode) return true;
  const threshold = getLightModeThresholdChars(plugin);
  if (typeof docLength === 'number' && docLength > threshold) return true;
  return false;
}

function getFileMode(plugin, filePath) {
  const fd = plugin.settings.columnWidths[filePath];
  if (!fd) return "normal";
  if (fd.mode === "light") return "light";
  return "normal";
}

function updateMemoryWidths(mem, fpd, colIndex, newWidth) {
  if (!mem) return;
  if (!mem.colWidths) mem.colWidths = [];
  while (mem.colWidths.length <= colIndex) mem.colWidths.push(1);
  mem.colWidths[colIndex] = Math.round(newWidth);
  if (!mem.widths) mem.widths = {};
  const key = fpd[colIndex] === null ? "null" : fpd[colIndex];
  if (!mem.widths[key]) mem.widths[key] = [];
  let occurrence = 0;
  for (let i = 0; i <= colIndex; i++) {
    const k = fpd[i] === null ? "null" : fpd[i];
    if (k === key) occurrence++;
  }
  occurrence--;
  while (mem.widths[key].length <= occurrence) mem.widths[key].push(1);
  mem.widths[key][occurrence] = Math.round(newWidth);
}

function resetTableDOM(table) {
  if (!table) return;
  table.querySelectorAll(".tcr-handle").forEach(h => h.remove());
  table.removeAttribute("data-tcr");
  table.removeAttribute("data-tcr-locked");
  table.removeAttribute("data-tcr-index");
  table.removeAttribute("data-tcr-fingerprint");
  table.style.removeProperty("width");
  table.style.removeProperty("min-width");
  table.style.removeProperty("table-layout");
  const colgroup = table.querySelector("colgroup");
  if (colgroup) colgroup.remove();
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  if (headerRow) {
    headerRow.querySelectorAll("th, td").forEach(cell => {
      cell.style.removeProperty("width");
      cell.style.removeProperty("min-width");
      cell.style.removeProperty("max-width");
    });
  }
}

function matchAndMigrateTablesForFile(plugin, filePath, currentTables) {
  const isFirstMigration = !plugin._migrationLoggedFiles.has(filePath);
  if (isFirstMigration) {
    dataLog("MATCH START", filePath);
  }

  const memPrefix = `${filePath}::`;
  const memKeys = [];
  plugin.tableMemory.forEach((_, key) => {
    if (key.startsWith(memPrefix) && !key.startsWith(`${filePath}::light::`)) memKeys.push(key);
  });

  let authorityMap = new Map();
  let authoritySource = "none";
  if (memKeys.length > 0) {
    authoritySource = "memory";
    memKeys.forEach(key => {
      const index = parseInt(key.slice(memPrefix.length));
      const mem = plugin.tableMemory.get(key);
      if (mem) authorityMap.set(index, mem);
    });
  } else {
    const fileData = plugin.settings.columnWidths[filePath] || {};
    const tablesData = (fileData && fileData.mode) ? (fileData.tables || {}) : fileData;
    authoritySource = "disk";
    for (const idxStr in tablesData) {
      const index = parseInt(idxStr);
      if (isNaN(index)) continue;
      const saved = tablesData[idxStr];
      authorityMap.set(index, {
        fingerprintB: saved.fingerprintB || [],
        colWidths: saved.colWidths || [],
        widths: saved.widths || {}
      });
    }
  }

  if (isFirstMigration) {
    dataLog("Authority source:", authoritySource);
    authorityMap.forEach((mem, idx) => {
      dataLog(`  [Auth ${idx}] fpb=${JSON.stringify(mem.fingerprintB)} fpc=${JSON.stringify(shortFingerprintC(mem.fingerprintB))} widths=${JSON.stringify(mem.colWidths)}`);
    });
  }

  const authList = [];
  authorityMap.forEach((mem, index) => {
    authList.push({ authIndex: index, fpc: shortFingerprintC(mem.fingerprintB) });
  });

  if (isFirstMigration) {
    dataLog("Current tables:");
    currentTables.forEach(info => {
      dataLog(`  [Doc ${info.index}] fpd=${JSON.stringify(info.fpd)} fpb=${JSON.stringify(info.fpb)} fpc=${JSON.stringify(info.fpc)}`);
    });
  }

  const matchedAuthIndices = new Set();
  const newMemories = new Map();

  currentTables.forEach(info => {
    const newIndex = info.index;
    let matchedIndex = null;

    for (const auth of authList) {
      if (arraysEqual(info.fpc, auth.fpc)) {
        matchedIndex = auth.authIndex;
        break;
      }
    }

    if (matchedIndex === null) {
      const orphanMap = plugin.orphanedTableData.get(filePath);
      if (orphanMap && info.fpc.length > 0) {
        const fpKey = JSON.stringify(info.fpc);
        const orphan = orphanMap.get(fpKey);
        if (orphan) {
          const newColWidths = (orphan.colWidths || []).slice(0, info.fpd.length);
          while (newColWidths.length < info.fpd.length) newColWidths.push(1);
          newMemories.set(newIndex, {
            fingerprintB: info.fpb,
            colWidths: newColWidths,
            widths: orphan.widths ? JSON.parse(JSON.stringify(orphan.widths)) : {},
            lastFpd: info.fpd.slice()
          });
          orphan.timestamp = Date.now();
          if (isFirstMigration) dataLog(`  ORPHAN MATCH (kept): docIndex ${newIndex} reused orphan data`);
          return;
        }
      }
    }

    if (matchedIndex === null) {
      if (authorityMap.has(newIndex) && !matchedAuthIndices.has(newIndex)) {
        matchedIndex = newIndex;
        if (isFirstMigration) dataLog(`  FALLBACK: docIndex ${newIndex} -> authIndex ${newIndex} by index`);
      }
    }

    if (matchedIndex !== null) {
      matchedAuthIndices.add(matchedIndex);
      const authMem = authorityMap.get(matchedIndex);
      if (authMem) {
        const newColWidths = (authMem.colWidths || []).slice(0, info.fpd.length);
        while (newColWidths.length < info.fpd.length) newColWidths.push(1);
        const rebuiltWidths = buildWidthsFromColWidths(info.fpd, newColWidths);
        newMemories.set(newIndex, {
          fingerprintB: info.fpb,
          colWidths: newColWidths,
          widths: rebuiltWidths,
          lastFpd: info.fpd.slice()
        });
        if (isFirstMigration) dataLog(`  MATCH: docIndex ${newIndex} -> authIndex ${matchedIndex}, copied colWidths=${JSON.stringify(newColWidths)}`);
      } else {
        newMemories.set(newIndex, {
          fingerprintB: info.fpb,
          colWidths: info.fpd.map(() => 1),
          widths: {},
          lastFpd: info.fpd.slice()
        });
      }
    } else {
      newMemories.set(newIndex, {
        fingerprintB: info.fpb,
        colWidths: info.fpd.map(() => 1),
        widths: {},
        lastFpd: info.fpd.slice()
      });
      if (isFirstMigration) dataLog(`  NO MATCH: docIndex ${newIndex} -> default`);
    }
  });

  const unmatchedAuth = new Map(authorityMap);
  for (const idx of matchedAuthIndices) {
    unmatchedAuth.delete(idx);
  }

  if (unmatchedAuth.size > 0) {
    if (!plugin.orphanedTableData) plugin.orphanedTableData = new Map();
    let orphanMap = plugin.orphanedTableData.get(filePath);
    if (!orphanMap) {
      orphanMap = new Map();
      plugin.orphanedTableData.set(filePath, orphanMap);
    }
    const now = Date.now();
    unmatchedAuth.forEach((mem) => {
      const fpKey = JSON.stringify(shortFingerprintC(mem.fingerprintB));
      const existing = orphanMap.get(fpKey);
      if (existing) {
        existing.timestamp = now;
        existing.fingerprintB = mem.fingerprintB || [];
        existing.colWidths = mem.colWidths || [];
        existing.widths = mem.widths || {};
        if (isFirstMigration) dataLog(`  ORPHAN REFRESHED: fpb=${JSON.stringify(mem.fingerprintB)}`);
      } else {
        orphanMap.set(fpKey, {
          fingerprintB: mem.fingerprintB || [],
          colWidths: mem.colWidths || [],
          widths: mem.widths || {},
          timestamp: now
        });
        if (isFirstMigration) dataLog(`  ORPHAN ADDED: fpb=${JSON.stringify(mem.fingerprintB)}`);
      }
    });
  }

  const expireTime = Date.now() - 3 * 60 * 1000;
  if (plugin.orphanedTableData) {
    for (const [fp, orphanMap] of plugin.orphanedTableData.entries()) {
      for (const [key, val] of orphanMap) {
        if (val.timestamp <= expireTime) {
          orphanMap.delete(key);
          if (isFirstMigration) dataLog(`  ORPHAN CLEANUP: ${fp} key=${key}`);
        }
      }
    }
  }

  plugin.tableMemory.forEach((_, key) => {
    if (key.startsWith(memPrefix) && !key.startsWith(`${filePath}::light::`)) {
      plugin.tableMemory.delete(key);
    }
  });
  newMemories.forEach((mem, idx) => {
    plugin.tableMemory.set(`${filePath}::${idx}`, mem);
  });

  plugin._perfStats.matchMigrate++;

  if (isFirstMigration) {
    dataLog("MATCH END", filePath);
    plugin._migrationLoggedFiles.add(filePath);
  }
}

function applyWidthsToTable(table, widthArray, totalFixedWidth, autoFitEnabled = false, editorWidth = 0) {
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  const headerCells = headerRow ? headerRow.querySelectorAll("th, td") : [];
  const colCount = headerCells.length;

  let colgroup = table.querySelector("colgroup");
  if (!colgroup) {
    colgroup = document.createElement("colgroup");
    table.insertBefore(colgroup, table.firstChild);
  }
  while (colgroup.children.length < colCount) colgroup.appendChild(document.createElement("col"));
  while (colgroup.children.length > colCount) colgroup.removeChild(colgroup.lastChild);
  const cols = colgroup.querySelectorAll("col");

  for (let i = 0; i < colCount; i++) {
    let w = widthArray[i] !== undefined ? widthArray[i] : 1;
    if (w !== 1) w = Math.round(w);
    const current = cols[i].style.getPropertyValue('width').trim();
    const currentInt = current ? parseInt(current) : null;
    if (debugMode) {
      if (w === 1 && currentInt !== null) {
        dataLog(`applyWidthsToTable: table column ${i} current=${currentInt}px, setting to auto`);
      } else if (w !== 1 && currentInt !== w) {
        dataLog(`applyWidthsToTable: table column ${i} current=${currentInt ? currentInt+'px' : 'auto'}, setting to ${w}px`);
      }
    }

    if (w === 1) {
      if (current !== '') {
        cols[i].style.removeProperty("width");
        if (headerCells[i]) {
          headerCells[i].style.removeProperty("width");
          headerCells[i].style.removeProperty("min-width");
          headerCells[i].style.removeProperty("max-width");
        }
      }
    } else {
      if (currentInt !== w) {
        cols[i].style.setProperty("width", `${w}px`, "important");
        if (headerCells[i]) {
          headerCells[i].style.setProperty("width", `${w}px`, "important");
          headerCells[i].style.setProperty("min-width", `${w}px`, "important");
          headerCells[i].style.setProperty("max-width", `${w}px`, "important");
        }
      }
    }
  }

  if (table.style.getPropertyValue("table-layout") !== "fixed" ||
      table.style.getPropertyPriority("table-layout") !== "important") {
    table.style.setProperty("table-layout", "fixed", "important");
  }

  if (totalFixedWidth > 0) {
    const tw = Math.round(totalFixedWidth);
    const finalWidth = (autoFitEnabled && editorWidth > tw) ? editorWidth : tw;
    const targetW = Math.round(finalWidth);
    // 【本轮修复】表宽样式写入前比对当前值，相同则跳过，避免无谓的 setProperty
    const currentMin = parseInt(table.style.getPropertyValue('min-width')) || 0;
    const currentW = parseInt(table.style.getPropertyValue('width')) || 0;
    if (currentMin !== tw) {
      table.style.setProperty('min-width', tw + 'px', 'important');
    }
    if (currentW !== targetW) {
      table.style.setProperty('width', targetW + 'px', 'important');
    }
  }
}

// ===== 智能列宽初始化 =====
function getSmartWidthByAvgChars(avgChars) {
  if (avgChars < 5) return 100;
  if (avgChars < 15) return 200;
  if (avgChars < 30) return 300;
  if (avgChars < 60) return 400;
  return 500;
}

// 计算某一列的平均字符数（含标题行 + 数据行，中英文均算 1 字符）
// 当表格没有 <thead> 结构时，避免标题行被重复计入平均值。
function computeColumnAvgChars(table, colIndex) {
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  if (!headerRow) return 0;
  const headerCells = headerRow.querySelectorAll("th, td");
  const colCount = headerCells.length;
  if (colIndex >= colCount) return 0;

  let totalChars = 0;
  let totalCells = 0;

  // 标题行
  const headerText = getCellText(headerCells[colIndex]) || "";
  totalChars += headerText.length;
  totalCells += 1;

  // 数据行：若无 thead，headerRow 位于 tbody 内，需要从 dataRows 中排除
  const headerInThead = headerRow.closest('thead') !== null;
  const tbody = table.querySelector("tbody");
  const allDataRows = tbody ? Array.from(tbody.querySelectorAll("tr")) : [];
  const dataRows = headerInThead ? allDataRows : allDataRows.filter(r => r !== headerRow);
  dataRows.forEach(row => {
    const cells = row.querySelectorAll("td, th");
    if (colIndex < cells.length) {
      const t = getCellText(cells[colIndex]) || "";
      totalChars += t.length;
      totalCells += 1;
    }
  });

  if (totalCells === 0) return 0;
  return totalChars / totalCells;
}

function computeSmartColWidths(table, colCount) {
  const result = [];
  for (let i = 0; i < colCount; i++) {
    const avg = computeColumnAvgChars(table, i);
    const w = getSmartWidthByAvgChars(avg);
    result.push(w);
    dataLog(`smartInitTableWidths: column ${i} avgChars=${avg.toFixed(1)} -> width=${w}px`);
  }
  return result;
}

function isTableUninitialized(mem) {
  if (!mem) return true;
  if (mem.widths && Object.keys(mem.widths).length > 0) return false;
  if (!mem.colWidths || mem.colWidths.length === 0) return true;
  return mem.colWidths.every(w => w === 1);
}

function attachDragBehavior(plugin, handle, table, colIndex, filePath, tableIndex, fpd, isTemporary = false, mdView) {
  const onPointerDown = (e) => {
    if (mdView && !isMainWindowLeaf(plugin, mdView.leaf)) {
      e.preventDefault();
      e.stopImmediatePropagation();
      return;
    }
    if (e.button !== 0) return;
    e.preventDefault();
    e.stopPropagation();
    e.stopImmediatePropagation();

    const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
    const headerCells = headerRow ? headerRow.querySelectorAll("th, td") : [];
    const th = headerCells[colIndex];
    if (!th) return;
    const initialWidth = Math.round(th.getBoundingClientRect().width);

    // Pointer Capture：将后续 pointermove/pointerup/pointercancel 重定向到 handle，
    // 使得即使指针拖出窗口也能持续接收事件，且松手时一定触发 pointerup。
    // 【本轮修复】若 setPointerCapture 失败（某些触摸设备），退化为在 document 上监听。
    const pointerId = e.pointerId;
    let captured = false;
    try {
      handle.setPointerCapture(pointerId);
      captured = true;
    } catch (err) {
      dataLog("setPointerCapture failed, using document-level fallback:", err);
    }

    plugin._isDragging = true;
    const cmView = mdView.editor.cm;
    plugin._dragLock = { cmView, tableIndex };
    plugin._setApplyScanMode(cmView, mdView, 'high');

    const startX = e.clientX;
    const colgroup = table.querySelector("colgroup");
    const cols = colgroup ? colgroup.querySelectorAll("col") : [];

    handle.classList.add("tcr-dragging");
    document.body.classList.add("tcr-resizing");

    const onMove = (ev) => {
      ev.preventDefault();
      const delta = ev.clientX - startX;
      const newWidth = Math.max(plugin.settings.minColumnWidth, initialWidth + delta);
      const rounded = Math.round(newWidth);
      if (cols[colIndex]) {
        cols[colIndex].style.setProperty("width", `${rounded}px`, "important");
        if (headerCells[colIndex]) {
          headerCells[colIndex].style.setProperty("width", `${rounded}px`, "important");
          headerCells[colIndex].style.setProperty("min-width", `${rounded}px`, "important");
          headerCells[colIndex].style.setProperty("max-width", `${rounded}px`, "important");
        }
      }
      table.style.setProperty('min-width', '0', 'important');
      table.style.setProperty('width', 'auto', 'important');
    };

    const onUp = () => {
      handle.classList.remove("tcr-dragging");
      document.body.classList.remove("tcr-resizing");

      if (captured) {
        try { handle.releasePointerCapture(pointerId); } catch (err) {}
        captured = false;
        handle.removeEventListener("pointermove", onMove);
        handle.removeEventListener("pointerup", onUp);
        handle.removeEventListener("pointercancel", onUp);
      } else {
        document.removeEventListener("pointermove", onMove, true);
        document.removeEventListener("pointerup", onUp, true);
        document.removeEventListener("pointercancel", onUp, true);
      }

      const cmView = mdView.editor.cm;

      try {
        if (!isTemporary && filePath && isMainWindowLeaf(plugin, mdView.leaf)) {
          if (isDragLocked(plugin, filePath)) {
            dataLog("Drag end: file locked, skip saving width");
          } else {
            const colgroupNow = table.querySelector("colgroup");
            const colsNow = colgroupNow ? colgroupNow.querySelectorAll("col") : [];
            const c = colsNow[colIndex];
            if (c) {
              const w = Math.round(parseFloat(c.style.width));
              if (!isNaN(w)) {
                const mode = plugin.isLightMode(filePath) ? "light" : "normal";
                let memKey;
                if (mode === "light") {
                  const fpb = fingerprintB(fpd);
                  memKey = `${filePath}::light::${JSON.stringify(fpb)}`;
                } else {
                  memKey = `${filePath}::${tableIndex}`;
                }
                let mem = plugin.tableMemory.get(memKey);
                if (!mem) {
                  mem = { fingerprintB: fingerprintB(fpd), colWidths: fpd.map(() => 1), widths: {}, lastFpd: fpd.slice() };
                  plugin.tableMemory.set(memKey, mem);
                }
                let finalWidth = w;
                if (finalWidth < plugin.settings.minColumnWidth) finalWidth = plugin.settings.minColumnWidth;
                if (Math.abs(finalWidth - Math.round(initialWidth)) >= 1) {
                  updateMemoryWidths(mem, fpd, colIndex, finalWidth);
                  dataLog("Drag end: save width", finalWidth, "to", memKey);
                  dataLog(`Mem write: ${filePath} table ${tableIndex} titles: [${fpd.map(t => t ?? 'null').join(', ')}]`);

                  plugin.syncTableMemoryToSettings(filePath);
                  plugin.scheduleFileSave(filePath);

                  plugin._overwritePackages.delete(cmView);
                  invalidateOverwritePackageForFile(plugin, filePath);
                }
              }
            }
          }
        }
      } finally {
        plugin._dragLock = null;
        plugin._isDragging = false;
      }

      requestAnimationFrame(() => {
        if (cmView.dom.isConnected) {
          plugin.processEditorTables(cmView, mdView, true).catch(() => {});
        }
      });
      plugin._setApplyScanMode(cmView, mdView, 'high');
    };

    if (captured) {
      handle.addEventListener("pointermove", onMove);
      handle.addEventListener("pointerup", onUp);
      handle.addEventListener("pointercancel", onUp);
    } else {
      document.addEventListener("pointermove", onMove, true);
      document.addEventListener("pointerup", onUp, true);
      document.addEventListener("pointercancel", onUp, true);
    }
  };

  handle.addEventListener("pointerdown", onPointerDown, true);
  handle.addEventListener("mousedown", (e) => { e.stopPropagation(); }, true);
}

// ===== 阅读模式后处理器 (已注释) =====
/*
var tableResizePostProcessor = (plugin) => async (el, ctx) => {
  ...
};
*/

function getFilePathFromCmView(plugin, cmView) {
  const leaves = plugin.app.workspace.getLeavesOfType('markdown');
  for (const leaf of leaves) {
    if (leaf.view?.editor?.cm === cmView) {
      return leaf.view.file?.path || null;
    }
  }
  return null;
}

// 新增可选 filePath 参数，避免重复遍历所有 markdown 叶子。
function getTableIndexByStartLine(plugin, cmView, startLine, filePath) {
  if (!filePath) {
    filePath = getFilePathFromCmView(plugin, cmView);
  }
  if (!filePath) return -1;
  const rowNumbers = plugin._rowNumbersCache.get(filePath);
  if (!rowNumbers || rowNumbers.length === 0) return -1;
  for (let i = rowNumbers.length - 1; i >= 0; i--) {
    if (rowNumbers[i].rowNumber <= startLine) return i + 1;
  }
  return -1;
}

function getTableIndexFromDOM(plugin, cmView, table, filePath) {
  try {
    const pos = cmView.posAtDOM(table);
    const doc = cmView.state.doc;
    const line = doc.lineAt(pos).number;
    if (!filePath) {
      filePath = getFilePathFromCmView(plugin, cmView);
    }
    return getTableIndexByStartLine(plugin, cmView, line, filePath);
  } catch (e) {}
  return -1;
}

// 超时返回 null 而非 100，避免污染数据；超时 500ms。
async function fetchActualColumnWidth(plugin, cmView, tableIndex, colIndex, filePath) {
  const tables = cmView.dom.querySelectorAll("table");
  for (const table of tables) {
    const idx = getTableIndexFromDOM(plugin, cmView, table, filePath);
    if (idx === tableIndex) {
      const colgroup = table.querySelector("colgroup");
      if (colgroup) {
        const cols = colgroup.querySelectorAll("col");
        if (cols.length > colIndex && cols[colIndex]) {
          const width = cols[colIndex].getBoundingClientRect().width;
          if (width > 0) {
            const rounded = Math.round(width);
            dataLog(`fetchActualColumnWidth: table ${tableIndex} col ${colIndex} width=${rounded}`);
            return rounded;
          }
        }
      }
      const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
      if (headerRow) {
        const headerCells = headerRow.querySelectorAll("th, td");
        if (headerCells.length > colIndex && headerCells[colIndex]) {
          const width = headerCells[colIndex].getBoundingClientRect().width;
          if (width > 0) {
            const rounded = Math.round(width);
            dataLog(`fetchActualColumnWidth (fallback): table ${tableIndex} col ${colIndex} width=${rounded}`);
            return rounded;
          }
        }
      }
    }
  }

  // 表格不在视口或当前不可测量，短暂等待新表格出现
  return new Promise((resolve) => {
    const observer = new MutationObserver(() => {
      if (!cmView.dom.isConnected) {
        observer.disconnect();
        resolve(null);
        return;
      }
      const tables = cmView.dom.querySelectorAll("table");
      for (const table of tables) {
        const idx = getTableIndexFromDOM(plugin, cmView, table, filePath);
        if (idx === tableIndex) {
          const colgroup = table.querySelector("colgroup");
          if (colgroup) {
            const cols = colgroup.querySelectorAll("col");
            if (cols.length > colIndex && cols[colIndex]) {
              const width = cols[colIndex].getBoundingClientRect().width;
              if (width > 0) {
                observer.disconnect();
                const rounded = Math.round(width);
                dataLog(`fetchActualColumnWidth (waited): table ${tableIndex} col ${colIndex} width=${rounded}`);
                resolve(rounded);
                return;
              }
            }
          }
          const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
          if (headerRow) {
            const headerCells = headerRow.querySelectorAll("th, td");
            if (headerCells.length > colIndex && headerCells[colIndex]) {
              const width = headerCells[colIndex].getBoundingClientRect().width;
              if (width > 0) {
                observer.disconnect();
                const rounded = Math.round(width);
                dataLog(`fetchActualColumnWidth (waited fallback): table ${tableIndex} col ${colIndex} width=${rounded}`);
                resolve(rounded);
                return;
              }
            }
          }
        }
      }
    });
    observer.observe(cmView.dom, { childList: true, subtree: true });
    // 超时返回 null，调用方保持 colWidths[i] = 1，下次 tick 再试
    setTimeout(() => {
      observer.disconnect();
      dataLog(`fetchActualColumnWidth: timeout for table ${tableIndex} col ${colIndex}, returning null`);
      resolve(null);
    }, 500);
  });
}

// ===== 轻量模式：通过 DOM 表格的指纹 B 作为 key 查找或初始化数据 =====
async function getOrComputeLightOverwritePackage(plugin, cmView, table, filePath, autoFit, isMainWin) {
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  if (!headerRow) return null;
  const headerCells = headerRow.querySelectorAll("th, td");
  const colCount = headerCells.length;
  if (colCount === 0) return null;
  const fpd = stableFingerprintD(table, headerCells);
  if (!fpd) {
    dataLog(`Light mode: 表头处于编辑态且无历史指纹，本轮跳过 ${filePath}`);
    return null;
  }
  const fpb = fingerprintB(fpd);
  const fpbKey = JSON.stringify(fpb);
  const memKey = `${filePath}::light::${fpbKey}`;

  let viewPackage = plugin._overwritePackages.get(cmView);
  if (!viewPackage) {
    viewPackage = new Map();
    plugin._overwritePackages.set(cmView, viewPackage);
  }
  const pkgKey = `light::${fpbKey}`;
  if (viewPackage.has(pkgKey)) {
    return viewPackage.get(pkgKey);
  }

  let mem = plugin.tableMemory.get(memKey);
  if (!mem) {
    const fd = plugin.settings.columnWidths[filePath];
    const lightTables = (fd && fd.mode === "light") ? (fd.tables || {}) : {};
    const saved = lightTables[fpbKey];
    if (saved) {
      mem = {
        fingerprintB: saved.fingerprintB || fpb,
        colWidths: (saved.colWidths || []).map(w => Math.round(w)),
        widths: saved.widths ? JSON.parse(JSON.stringify(saved.widths)) : {}
      };
      plugin.tableMemory.set(memKey, mem);
      dataLog(`Light mode: loaded from settings for key ${fpbKey}`);
    }
  }

  let dataChanged = false;

  if (!mem || isTableUninitialized(mem)) {
    if (mem && mem._initPending) {
      dataLog(`Light mode: skip init, already pending for key ${fpbKey}`);
      return null;
    }
    const hadNoRecord = !mem;
    if (!mem) {
      mem = { fingerprintB: fpb, colWidths: [], widths: {} };
      plugin.tableMemory.set(memKey, mem);
    }
    const borrowed = hadNoRecord ? borrowCrossFileWidths(plugin, fpb, filePath, colCount) : null;
    if (borrowed) {
      mem.colWidths = borrowed.colWidths.slice();
      mem.widths = buildWidthsFromColWidths(fpd, mem.colWidths);
      dataLog(`Light mode: 跨文件借用命中，源 ${borrowed.filePath}，colWidths=${JSON.stringify(mem.colWidths)}`);
      dataChanged = true;
    } else {
      mem._initPending = true;
      try {
        dataLog(`Light mode: first-time init for table fpb=${fpbKey}, waiting 500ms`);
        await new Promise(r => setTimeout(r, 500));

        const smartColWidths = computeSmartColWidths(table, colCount);
        mem.colWidths = smartColWidths;
        mem.widths = buildWidthsFromColWidths(fpd, smartColWidths);
        dataLog(`Light mode: smart init done for ${fpbKey}, colWidths=${JSON.stringify(smartColWidths)}`);
        dataChanged = true;
      } finally {
        delete mem._initPending;
      }
    }
  }

  const editorWidth = cmView.dom.querySelector('.cm-sizer')?.clientWidth || cmView.dom.clientWidth;

  // 【本轮修复】light 模式下"1"的替换：只有测量到 > 0 的实际渲染宽度才写入，
  // 测量不到时保持 1 等下次 tick 再试，避免 1→100 永久污染。
  for (let i = 0; i < (mem.colWidths || []).length; i++) {
    if (mem.colWidths[i] === 1) {
      const colgroup = table.querySelector("colgroup");
      let measured = 0;
      if (colgroup) {
        const cols = colgroup.querySelectorAll("col");
        if (cols[i]) {
          const rect = cols[i].getBoundingClientRect().width;
          if (rect > 0) measured = Math.round(rect);
        }
      }
      if (measured > 0) {
        mem.colWidths[i] = measured;
        dataChanged = true;
      }
      // 否则保持 1，等下次 tick 表格可见时再测量
    } else {
      mem.colWidths[i] = Math.round(mem.colWidths[i]);
    }
  }

  let widthArray = (mem.colWidths || []).slice().map(w => Math.round(w));
  if (widthArray.length < colCount) {
    while (widthArray.length < colCount) widthArray.push(100);
  } else if (widthArray.length > colCount) {
    widthArray = widthArray.slice(0, colCount);
  }

  if (autoFit && editorWidth && editorWidth >= 100) {
    const total = widthArray.reduce((a,b)=>a+b,0);
    const comp = Math.max(0, editorWidth - total);
    if (comp > 0 && widthArray.length > 0) {
      widthArray[widthArray.length-1] += comp;
    }
  }

  const fixedSum = (mem.colWidths || []).reduce((a, b) => a + b, 0);
  let totalFixed;
  if (autoFit && editorWidth > fixedSum) {
    totalFixed = editorWidth;
  } else {
    totalFixed = fixedSum;
  }

  if (dataChanged && filePath) {
    plugin.syncTableMemoryToSettings(filePath);
    plugin.scheduleFileSave(filePath);
  }

  const data = { widths: widthArray, totalFixedWidth: Math.round(totalFixed) };
  viewPackage.set(pkgKey, data);
  cacheLog("Light overwrite cache computed for", filePath, "key", fpbKey, "data", data);
  return data;
}

async function getOrComputeOverwritePackage(plugin, cmView, tableIndex, filePath, autoFit, isMainWin, targetTable = null) {
  let viewPackage = plugin._overwritePackages.get(cmView);
  if (!viewPackage) {
    viewPackage = new Map();
    plugin._overwritePackages.set(cmView, viewPackage);
  }
  if (viewPackage.has(tableIndex)) {
    return viewPackage.get(tableIndex);
  }

  const memKey = `${filePath}::${tableIndex}`;
  let mem = plugin.tableMemory.get(memKey);
  if (!mem) {
    const fileData = plugin.settings.columnWidths[filePath];
    const tablesData = (fileData && fileData.mode) ? (fileData.tables || {}) : (fileData || {});
    if (tablesData && tablesData[String(tableIndex)]) {
      for (const idxStr in tablesData) {
        const idx = parseInt(idxStr);
        if (isNaN(idx)) continue;
        const saved = tablesData[idxStr];
        const key = `${filePath}::${idx}`;
        if (!plugin.tableMemory.has(key)) {
          plugin.tableMemory.set(key, {
            fingerprintB: saved.fingerprintB || [],
            colWidths: (saved.colWidths || []).map(w => Math.round(w)),
            widths: saved.widths ? JSON.parse(JSON.stringify(saved.widths)) : {},
            lastFpd: saved.lastFpd ? saved.lastFpd.slice() : new Array(saved.colWidths?.length || 0).fill(null)
          });
        }
      }
      mem = plugin.tableMemory.get(memKey);
      if (!mem) {
        if (!plugin._missingLogged.has(filePath)) plugin._missingLogged.set(filePath, new Set());
        const loggedSet = plugin._missingLogged.get(filePath);
        if (!loggedSet.has(tableIndex)) {
          cacheLog("Overwrite cache MISS for", filePath, "table", tableIndex, "(no memory after batch load)");
          loggedSet.add(tableIndex);
        }
        return null;
      }
    } else {
      if (!plugin._missingLogged.has(filePath)) plugin._missingLogged.set(filePath, new Set());
      const loggedSet = plugin._missingLogged.get(filePath);
      if (!loggedSet.has(tableIndex)) {
        cacheLog("Overwrite cache MISS for", filePath, "table", tableIndex, "(no memory)");
        loggedSet.add(tableIndex);
      }
      return null;
    }
  }

  const loggedSet = plugin._missingLogged?.get(filePath);
  if (loggedSet) {
    loggedSet.delete(tableIndex);
    if (loggedSet.size === 0) plugin._missingLogged.delete(filePath);
  }

  const editorWidth = cmView.dom.querySelector('.cm-sizer')?.clientWidth || cmView.dom.clientWidth;

  let dataChanged = false;

  const needsSmartInit = isTableUninitialized(mem);
  if (needsSmartInit) {
    if (mem._initPending) {
      dataLog(`Smart init: skip, already pending for table ${tableIndex} of ${filePath}`);
      return null;
    }
    // 【本轮优化】优先使用调用方传入的 targetTable，避免重复遍历视口内所有表格
    let tableForInit = targetTable;
    if (!tableForInit) {
      const tables = cmView.dom.querySelectorAll("table");
      for (const table of tables) {
        const idx = getTableIndexFromDOM(plugin, cmView, table, filePath);
        if (idx === tableIndex) { tableForInit = table; break; }
      }
    }
    if (tableForInit) {
      const initHeaderRow = tableForInit.querySelector("thead tr") || tableForInit.querySelector("tr");
      const initHeaderCells = initHeaderRow ? initHeaderRow.querySelectorAll("th, td") : null;
      const initFpd = initHeaderCells ? stableFingerprintD(tableForInit, initHeaderCells) : null;
      const hadNoRecord = !mem.colWidths || mem.colWidths.length === 0;
      const borrowed = hadNoRecord && initFpd && initFpd.length
        ? borrowCrossFileWidths(plugin, fingerprintB(initFpd), filePath, initFpd.length)
        : null;
      if (borrowed && initFpd) {
        mem.colWidths = borrowed.colWidths.slice();
        mem.widths = buildWidthsFromColWidths(initFpd, mem.colWidths);
        mem.fingerprintB = fingerprintB(initFpd);
        mem.lastFpd = initFpd.slice();
        dataLog(`跨文件借用命中：源 ${borrowed.filePath}，table ${tableIndex} of ${filePath}，colWidths=${JSON.stringify(mem.colWidths)}`);
        dataChanged = true;
      } else {
        mem._initPending = true;
        try {
          dataLog(`Smart init: waiting 500ms for table ${tableIndex} of ${filePath}`);
          await new Promise(r => setTimeout(r, 500));
          const headerRow = tableForInit.querySelector("thead tr") || tableForInit.querySelector("tr");
          if (headerRow) {
            const headerCells = headerRow.querySelectorAll("th, td");
            const colCount = headerCells.length;
            const smartColWidths = computeSmartColWidths(tableForInit, colCount);
            while (mem.colWidths.length < colCount) mem.colWidths.push(1);
            for (let i = 0; i < colCount; i++) {
              mem.colWidths[i] = smartColWidths[i];
            }
            const fpd = stableFingerprintD(tableForInit, headerCells);
            if (fpd) {
              mem.widths = buildWidthsFromColWidths(fpd, mem.colWidths);
              mem.fingerprintB = fingerprintB(fpd);
              mem.lastFpd = fpd.slice();
            }
            dataLog(`Smart init done: table ${tableIndex} of ${filePath}, colWidths=${JSON.stringify(smartColWidths)}`);
            dataChanged = true;
          }
        } finally {
          delete mem._initPending;
        }
      }
    }
  }

  // 处理剩余的 1（单列自适应替换）
  for (let i = 0; i < (mem.colWidths || []).length; i++) {
    if (mem.colWidths[i] === 1) {
      const actual = await fetchActualColumnWidth(plugin, cmView, tableIndex, i, filePath);
      if (actual !== null && actual > 0) {
        mem.colWidths[i] = actual;
        dataChanged = true;
      }
      // 返回 null 时保持 1，等下次扫描再试（表格尚未出现在视口）
    } else {
      mem.colWidths[i] = Math.round(mem.colWidths[i]);
    }
  }

  if (dataChanged && filePath) {
    plugin.syncTableMemoryToSettings(filePath);
    plugin.scheduleFileSave(filePath);
  }

  let widthArray = (mem.colWidths || []).slice().map(w => Math.round(w));

  if (autoFit && editorWidth && editorWidth >= 100) {
    const total = widthArray.reduce((a,b)=>a+b,0);
    const comp = Math.max(0, editorWidth - total);
    if (comp > 0 && widthArray.length > 0) {
      widthArray[widthArray.length-1] += comp;
    }
  }

  const fixedSum = (mem.colWidths || []).reduce((a, b) => a + b, 0);

  let totalFixed;
  if (autoFit && editorWidth > fixedSum) {
    totalFixed = editorWidth;
  } else {
    totalFixed = fixedSum;
  }

  const data = { widths: widthArray, totalFixedWidth: Math.round(totalFixed) };
  viewPackage.set(tableIndex, data);
  cacheLog("Overwrite cache computed for", filePath, "table", tableIndex, "data", data);
  return data;
}

function clearOverwritePackageForView(plugin, cmView) {
  plugin._overwritePackages.delete(cmView);
  cacheLog("Cleared overwrite package for a view");
}

function clearOverwritePackageForFile(plugin, filePath) {
  const leaves = plugin.app.workspace.getLeavesOfType('markdown');
  const cmViewsToDelete = [];
  for (const cmView of plugin._overwritePackages.keys()) {
    const leaf = leaves.find(l => l.view?.editor?.cm === cmView);
    if (leaf && leaf.view.file?.path === filePath) {
      cmViewsToDelete.push(cmView);
    }
  }
  for (const cmView of cmViewsToDelete) {
    plugin._overwritePackages.delete(cmView);
  }
  cacheLog("Cleared overwrite packages for file:", filePath);
}

function invalidateOverwritePackageForFile(plugin, filePath) {
  const affectedViews = [];
  const leaves = plugin.app.workspace.getLeavesOfType('markdown');
  
  for (const [cmView, pkg] of plugin._overwritePackages.entries()) {
    if (cmView === plugin._currentCmView) continue;
    const leaf = leaves.find(l => l.view?.editor?.cm === cmView);
    if (leaf && leaf.view && leaf.view.file?.path === filePath) {
      affectedViews.push({ cmView, mdView: leaf.view });
      plugin._overwritePackages.delete(cmView);
    }
  }
  
  if (affectedViews.length > 0) {
    cacheLog("Invalidated overwrite packages for file:", filePath);
    requestAnimationFrame(() => {
      for (const { cmView, mdView } of affectedViews) {
        if (cmView.dom?.isConnected) {
          plugin.processEditorTables(cmView, mdView).catch(() => {});
        }
      }
    });
  }
}

function isTableDragging(plugin, cmView, tableIndex) {
  if (!plugin._dragLock) return false;
  return plugin._dragLock.tableIndex === tableIndex && plugin._dragLock.cmView === cmView;
}

function removeAllTableMinWidth(cmView) {
  const tables = cmView.dom.querySelectorAll("table");
  tables.forEach(table => {
    table.style.removeProperty("min-width");
    table.style.removeProperty("width");
  });
}

// ===== 轻量模式数据转换 =====

// 常规 → 轻量：用指纹 E（指纹 B 去除 Markdown 标记后再排序）作为 key。
function convertToLightMode(plugin, filePath) {
  const memPrefix = `${filePath}::`;
  const lightPrefix = `${filePath}::light::`;
  const newMemories = new Map();
  const seenKeys = new Set();

  const normalEntries = [];
  plugin.tableMemory.forEach((mem, key) => {
    if (key.startsWith(lightPrefix)) return;
    if (key.startsWith(memPrefix)) {
      normalEntries.push({ key, mem });
    }
  });
  normalEntries.sort((a, b) => {
    const ia = parseInt(a.key.slice(memPrefix.length));
    const ib = parseInt(b.key.slice(memPrefix.length));
    return ia - ib;
  });

  normalEntries.forEach(({ mem }) => {
    const fpb = mem.fingerprintB || [];
    const fpe = fingerprintE(fpb);
    const fpeKey = JSON.stringify(fpe);
    if (seenKeys.has(fpeKey)) return;
    seenKeys.add(fpeKey);
    const originalWidths = mem.widths ? JSON.parse(JSON.stringify(mem.widths)) : {};
    const strippedWidths = {};
    for (const k in originalWidths) {
      const strippedK = k === "null" ? "null" : stripMarkdown(k);
      const finalK = strippedK === '' ? "null" : strippedK;
      if (!strippedWidths[finalK]) strippedWidths[finalK] = [];
      strippedWidths[finalK] = strippedWidths[finalK].concat(originalWidths[k]);
    }
    newMemories.set(`${lightPrefix}${fpeKey}`, {
      fingerprintB: fpe,
      colWidths: (mem.colWidths || []).slice(),
      widths: strippedWidths
    });
  });

  plugin.tableMemory.forEach((_, key) => {
    if (key.startsWith(memPrefix)) plugin.tableMemory.delete(key);
  });
  newMemories.forEach((mem, key) => {
    plugin.tableMemory.set(key, mem);
  });

  dataLog(`convertToLightMode: ${filePath}, converted ${newMemories.size} tables (with fingerprint E)`);
  plugin.syncTableMemoryToSettings(filePath);
  plugin.scheduleFileSave(filePath);
}

// 轻量 → 常规：用指纹 E 从轻量数据里查询，用 lightMem.widths 重建 colWidths。
function convertToNormalMode(plugin, filePath, currentTables) {
  const memPrefix = `${filePath}::`;
  const lightPrefix = `${filePath}::light::`;

  const lightMap = new Map();
  plugin.tableMemory.forEach((mem, key) => {
    if (key.startsWith(lightPrefix)) {
      const fpeKey = key.slice(lightPrefix.length);
      lightMap.set(fpeKey, mem);
    }
  });

  // 【本轮修复】守卫：若 currentTables 为空但 light 数据存在，跳过，避免误清
  if (currentTables.length === 0 && lightMap.size > 0) {
    dataLog(`convertToNormalMode: skip, currentTables empty but light data exists for ${filePath}`);
    return;
  }

  plugin.tableMemory.forEach((_, key) => {
    if (key.startsWith(memPrefix)) plugin.tableMemory.delete(key);
  });

  currentTables.forEach(info => {
    const fpe = fingerprintE(info.fpb);
    const fpeKey = JSON.stringify(fpe);
    const lightMem = lightMap.get(fpeKey);
    let newMem;
    if (lightMem) {
      // 用当前表格的 fpd 去标记后，作为 key 从 lightMem.widths 里按出现顺序取列宽
      const strippedFpd = info.fpd.map(t => {
        if (t === null) return null;
        const s = stripMarkdown(t);
        return s === '' ? null : s;
      });
      const colWidths = rebuildColWidthsFromWidthsMap(strippedFpd, lightMem.widths || {});
      while (colWidths.length < info.fpd.length) colWidths.push(1);
      const rebuiltWidths = buildWidthsFromColWidths(info.fpd, colWidths);
      newMem = {
        fingerprintB: info.fpb,
        colWidths,
        widths: rebuiltWidths,
        lastFpd: info.fpd.slice()
      };
    } else {
      newMem = {
        fingerprintB: info.fpb,
        colWidths: info.fpd.map(() => 1),
        widths: {},
        lastFpd: info.fpd.slice()
      };
    }
    plugin.tableMemory.set(`${filePath}::${info.index}`, newMem);
  });

  dataLog(`convertToNormalMode: ${filePath}, converted ${currentTables.length} tables (with fingerprint E, rebuilt from widths)`);
  plugin.syncTableMemoryToSettings(filePath);
  plugin.scheduleFileSave(filePath);
}

// ===== 二级确认弹窗 =====
// 内联样式已移至 CSS 类（styles.css 中的 .tcr-confirm-details 控制）。
class ConfirmModal extends import_obsidian2.Modal {
  constructor(app, title, message, onConfirm, detailsList = null) {
    super(app);
    this.title = title;
    this.message = message;
    this.onConfirm = onConfirm;
    this.detailsList = detailsList;
  }
  onOpen() {
    const { contentEl } = this;
    contentEl.empty();
    contentEl.createEl('h3', { text: this.title });
    contentEl.createEl('p', { text: this.message });

    if (this.detailsList && this.detailsList.length > 0) {
      const listEl = contentEl.createEl('ul', { cls: 'tcr-confirm-details' });
      this.detailsList.forEach(item => {
        listEl.createEl('li', { text: item });
      });
    }

    new import_obsidian2.Setting(contentEl)
      .addButton(btn => btn
        .setButtonText('取消')
        .onClick(() => this.close()))
      .addButton(btn => btn
        .setButtonText('确认')
        .setWarning()
        .onClick(() => {
          this.onConfirm();
          this.close();
        }));
  }
  onClose() {
    this.contentEl.empty();
  }
}

// ===== 主插件类 =====
var TableColumnResizePlugin = class extends import_obsidian2.Plugin {
  constructor() {
    super(...arguments);
    this.settings = DEFAULT_SETTINGS;
    this.tableMemory = new Map();
    this.fileSaveTimers = new Map();
    this.orphanedTableData = new Map();
    this.fileAccessStack = [];
    this._activeFilePaths = new Set();
    this._pendingCloseTimers = new Map();
    this._resizeObservers = new Map();
    this._resizeDebounceTimers = new Map();
    this._isDragging = false;
    this._overwritePackages = new Map();
    this._dragLock = null;
    this._rowNumbersCache = new Map();
    this._applyScanStates = new Map();
    this._sourceScanStates = new Map();
    this._dormantStates = new Map();
    this._regularModeLoaded = false;
    this._currentMainWin = false;
    this._currentCmView = null;
    this._migrationLoggedFiles = new Set();
    this._lastDynamicInfo = new Map();
    this._missingLogged = new Map();
    this._sourceScanBusy = false;
    this._fileModes = new Map();
    this._perfStats = {
      scanCycle: 0,
      processEditorTables: 0,
      fileSaveScheduled: 0,
      matchMigrate: 0,
      autoFitReplace: 0,
    };
    this._perfInterval = null;
  }

  async onload() {
    await this.loadSettings();
    debugMode = this.settings.debugMode;
    securityLog("Plugin loaded, starting in maintenance mode");

    if (debugMode) {
      this._perfInterval = setInterval(() => {
        if (!debugMode) return;
        const s = this._perfStats;
        if (s.scanCycle > 0 || s.processEditorTables > 0 || s.fileSaveScheduled > 0 || s.matchMigrate > 0 || s.autoFitReplace > 0) {
          dataLog(`[PERF] scan=${s.scanCycle} process=${s.processEditorTables} save=${s.fileSaveScheduled} migrate=${s.matchMigrate} autoFit=${s.autoFitReplace}`);
        }
        s.scanCycle = 0;
        s.processEditorTables = 0;
        s.fileSaveScheduled = 0;
        s.matchMigrate = 0;
        s.autoFitReplace = 0;
      }, 5000);
      this.registerInterval(this._perfInterval);
    }

    startSidebarTableObserver(this);
    this.addSettingTab(new TableResizeSettingTab(this.app, this));

    setupEditorEvents(this);

    this.registerEvent(
      this.app.vault.on("rename", (file, oldPath) => {
        const newPath = file.path;
        if (this.settings.columnWidths[oldPath]) {
          this.settings.columnWidths[newPath] = this.settings.columnWidths[oldPath];
          delete this.settings.columnWidths[oldPath];
        }
        const newMemory = new Map();
        this.tableMemory.forEach((value, key) => {
          if (key.startsWith(`${oldPath}::`)) {
            const suffix = key.slice(oldPath.length + 2);
            newMemory.set(`${newPath}::${suffix}`, value);
          } else {
            newMemory.set(key, value);
          }
        });
        this.tableMemory = newMemory;
        const oldMode = this._fileModes.get(oldPath);
        if (oldMode !== undefined) {
          this._fileModes.set(newPath, oldMode);
          this._fileModes.delete(oldPath);
        }
        this.saveSettings();
      })
    );

    this.app.workspace.onLayoutReady(() => {
      this.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
        const mdView = leaf.view;
        const cmView = mdView?.editor?.cm;
        if (cmView && cmView.dom) {
          const isMainWin = isMainWindowLeaf(this, leaf);
          this._currentMainWin = isMainWin;
          securityLog(isMainWin ? "Main Window" : "New Window", "- onLayoutReady initial processing");
          if (isMainWin && !this._regularModeLoaded) {
            loadRegularModeFeatures(this);
          }
          if (cmView.state.doc.lines >= 3) {
            this.maybeSwitchMode(cmView, mdView);
            const filePath = mdView.file?.path;
            const lightMode = filePath ? this.isLightMode(filePath) : false;
            if (!lightMode) {
              this.initSourceScan(cmView, mdView, false);
            }
            this.initApplyScan(cmView, mdView);
          } else {
            dataLog(`Document has less than 3 lines, skip scan init for ${mdView.file?.path}`);
          }
        }
      });
    });
  }

  maybeSwitchMode(cmView, mdView) {
    const filePath = mdView.file?.path;
    if (!filePath) return;
    const docLength = cmView.state.doc.length;
    const currentMode = this._fileModes.get(filePath) || getFileMode(this, filePath);
    const shouldLight = shouldBeLightMode(this, filePath, docLength);

    if (currentMode !== "light" && shouldLight) {
      securityLog(`Switch to light mode: ${filePath} (docLength=${docLength})`);
      this._fileModes.set(filePath, "light");
      if (!this.settings.columnWidths[filePath]) {
        this.settings.columnWidths[filePath] = { mode: "light", tables: {} };
      } else {
        this.settings.columnWidths[filePath].mode = "light";
      }
      this._rowNumbersCache.delete(filePath);
      this._dormantStates.delete(filePath);
      convertToLightMode(this, filePath);
      this.scheduleFileSave(filePath);
      this._overwritePackages.delete(cmView);
      new import_obsidian2.Notice(`已进入轻量模式：${filePath}（字符数 ${docLength}）`, 4000);
    } else if (currentMode === "light" && !shouldLight) {
      securityLog(`Switch to normal mode (pending): ${filePath} (docLength=${docLength})`);
      this._fileModes.set(filePath, "normal");
      this._dormantStates.delete(filePath);
      this._overwritePackages.delete(cmView);
      new import_obsidian2.Notice(`已恢复常规模式：${filePath}`, 4000);
    }
  }

  isLightMode(filePath) {
    if (this._fileModes.has(filePath)) return this._fileModes.get(filePath) === "light";
    return getFileMode(this, filePath) === "light";
  }

  _pauseSourceScanForNoVisibleTables(cmView, filePath) {
    const rowNumbers = this._rowNumbersCache.get(filePath) || [];
    if (rowNumbers.length === 0) return;

    const current = this._dormantStates.get(filePath);
    if (current && current.mode === 'dormant') return;

    this._dormantStates.set(filePath, {
      mode: 'dormant',
      dormantBaseLines: cmView.state.doc.lines,
      accumulatedChange: 0,
      reason: 'no-visible-tables'
    });
    dataLog(`Source scan paused (no visible tables): ${filePath}, lines=${cmView.state.doc.lines}`);
  }

  _resumeSourceScanFromNoVisibleTables(filePath) {
    const state = this._dormantStates.get(filePath);
    if (!state || state.mode !== 'dormant') return;
    if (state.reason !== 'no-visible-tables') return;

    state.mode = 'active';
    state.accumulatedChange = 0;
    dataLog(`Source scan resumed (visible table detected): ${filePath}`);
  }

  scanInvalidColumnWidths() {
    const paths = Object.keys(this.settings.columnWidths);
    const invalid = [];
    for (const path of paths) {
      if (!this.app.vault.getAbstractFileByPath(path)) {
        invalid.push(path);
      }
    }
    return invalid;
  }

  async cleanInvalidColumnWidths(invalidPaths) {
    let count = 0;
    for (const path of invalidPaths) {
      if (this.settings.columnWidths[path] !== undefined) {
        delete this.settings.columnWidths[path];
        count++;
      }
    }
    if (count > 0) {
      await this.saveSettings();
    }
    return count;
  }

  // 用源码扫描校正轻量模式攒下的表头指纹。
  // 依据：源码扫描得到的表格数量与表头是绝对正确的，轻量模式自己攒的键可能因编辑态读到渲染中间态而多出变体。
  // 做法：把 data 里仍存在的文件逐个读出内容，套上 doc 适配器走同一条扫描函数，得到该文件真实存在的表头指纹E 集合；
  // mode 为 light 的条目里键不在这个集合中的判为无效删除。常规模式的键是序号，由匹配迁移自己维护，不在本次校正范围。
  // 这是低频的手动操作，全量读文件与扫描的开销可以接受，不参与任何自动循环。
  async reconcileLightEntriesBySourceScan() {
    const store = this.settings.columnWidths || {};
    const paths = Object.keys(store);
    let scanned = 0;
    let removed = 0;
    let skippedMissing = 0;
    for (const filePath of paths) {
      const entry = store[filePath];
      if (!entry || entry.mode !== "light") continue;
      if (!entry.tables || Object.keys(entry.tables).length === 0) continue;
      const file = this.app.vault.getAbstractFileByPath(filePath);
      if (!file) { skippedMissing++; continue; }
      let text = "";
      try {
        text = await this.app.vault.cachedRead(file);
      } catch (e) {
        securityLog("reconcile: 读取失败，跳过", filePath);
        continue;
      }
      const doc = makeDocLike(text);
      const rowNumbers = this.scanTableRowNumbersFromDoc(doc);
      const truth = new Set();
      for (const rn of rowNumbers) {
        const fpd = getTableHeaderCellsFromDoc(doc, rn.rowNumber);
        try {
          truth.add(JSON.stringify(fingerprintE(fingerprintB(fpd))));
        } catch (e) { }
      }
      scanned++;
      for (const k in entry.tables) {
        if (!truth.has(k)) {
          delete entry.tables[k];
          removed++;
          dataLog(`reconcile: 删除无效指纹 ${filePath} ${k.slice(0, 60)}`);
        }
      }
      securityLog(`reconcile: ${filePath} 源码表 ${rowNumbers.length} 张，校正后保留 ${Object.keys(entry.tables).length} 条`);
    }
    if (scanned > 0) {
      await this.saveSettings();
    }
    return { scanned, removed, skippedMissing };
  }

  initSourceScan(cmView, mdView, skipInitialScan = false) {
    if (this._sourceScanStates.has(cmView)) return;
    const state = {
      lastRowNumbers: null,
      lastTotalLines: cmView.state.doc.lines,
      lastTotalChars: cmView.state.doc.length,
      initialMatchDone: false,
      firstEditOccurred: false,
      lastCursorLine: null,
      _lastContentHash: null,
    };
    this._sourceScanStates.set(cmView, state);
    if (!skipInitialScan) {
      this.performSourceScan(cmView, mdView);
    }
  }

  performSourceScan(cmView, mdView) {
    if (this._isDragging) return;

    const filePath = mdView.file?.path;
    if (!filePath) return;
    const state = this._sourceScanStates.get(cmView);
    if (!state) return;

    if (this.isLightMode(filePath)) {
      dataLog(`performSourceScan: skipped, file is in light mode: ${filePath}`);
      return;
    }

    if (state.initialMatchDone) {
      const activeLeaf = this.app.workspace.activeLeaf;
      if (!activeLeaf || !(activeLeaf.view instanceof import_obsidian2.MarkdownView) || activeLeaf.view.editor?.cm !== cmView) {
        return;
      }
    }

    this._sourceScanBusy = true;
    try {
      const doc = cmView.state.doc;
      const rowNumbers = this.scanTableRowNumbersFromDoc(doc);
      const prevRowNumbers = state.lastRowNumbers || [];
      const structureChanged = rowNumbers.length !== prevRowNumbers.length;

      this._rowNumbersCache.set(filePath, rowNumbers);
      state.lastRowNumbers = rowNumbers;
      state.lastTotalLines = doc.lines;
      state.lastTotalChars = doc.length;

      const currentTables = [];
      for (let i = 0; i < rowNumbers.length; i++) {
        // isNormalTable 字段为将来阅读模式保留，当前未使用。
        const fpd = getTableHeaderCellsFromDoc(doc, rowNumbers[i].rowNumber);
        const fpb = fingerprintB(fpd);
        const fpc = shortFingerprintC(fpb);
        currentTables.push({ index: i + 1, fpd, fpb, fpc });
      }

      const titlesMatrix = currentTables.map(t => t.fpd.map(c => c ?? 'null'));
      const prevInfo = this._lastDynamicInfo.get(filePath);
      const prevTitles = prevInfo?.titles || [];
      let logChanged = false;
      if (prevTitles.length !== titlesMatrix.length) logChanged = true;
      else {
        for (let i = 0; i < titlesMatrix.length; i++) {
          if (!arraysEqual(titlesMatrix[i], prevTitles[i])) { logChanged = true; break; }
        }
      }
      if (logChanged) {
        dataLog(`Dynamic index changed for ${filePath}:`);
        titlesMatrix.forEach((titles, idx) => dataLog(`  table ${idx + 1}: [${titles.join(', ')}]`));
        this._lastDynamicInfo.set(filePath, { tableCount: rowNumbers.length, titles: titlesMatrix });
      }

      const settingMode = getFileMode(this, filePath);
      if (settingMode === "light" && this._fileModes.get(filePath) === "normal") {
        convertToNormalMode(this, filePath, currentTables);
        if (!this.settings.columnWidths[filePath]) this.settings.columnWidths[filePath] = { mode: "normal", tables: {} };
        else this.settings.columnWidths[filePath].mode = "normal";
        this.scheduleFileSave(filePath);
      }

      if (filePath) {
        if (structureChanged || !state.initialMatchDone) {
          const hasExistingData = this.settings.columnWidths[filePath]
            && (this.settings.columnWidths[filePath].tables
              ? Object.keys(this.settings.columnWidths[filePath].tables).length > 0
              : Object.keys(this.settings.columnWidths[filePath]).length > 0);

          if (currentTables.length > 0 || !hasExistingData) {
            if (currentTables.length > 0 || hasExistingData) {
              matchAndMigrateTablesForFile(this, filePath, currentTables);
              this.syncTableMemoryToSettings(filePath);
              this.scheduleFileSave(filePath);
            }
            state.initialMatchDone = true;

            removeAllTableMinWidth(cmView);
            this._overwritePackages.delete(cmView);
            invalidateOverwritePackageForFile(this, filePath);
          }
        } else {
          let anyColCountChanged = false;
          let anyOrderChanged = false;
          for (const ct of currentTables) {
            const memKey = `${filePath}::${ct.index}`;
            const mem = this.tableMemory.get(memKey);
            if (!mem) continue;

            if (!mem.lastFpd) mem.lastFpd = new Array(ct.fpd.length).fill(null);

            const oldLen = mem.fingerprintB.length;
            const newLen = ct.fpd.length;
            let needRebuild = false;

            if (newLen !== oldLen) {
              needRebuild = true;
              anyColCountChanged = true;
            } else if (arraysEqual(mem.fingerprintB, ct.fpb)) {
              if (!arraysEqual(mem.lastFpd, ct.fpd)) {
                needRebuild = true;
                anyOrderChanged = true;
              }
            }

            if (needRebuild) {
              mem.colWidths = rebuildColWidthsFromWidthsMap(ct.fpd, mem.widths);
            }

            if (!arraysEqual(mem.fingerprintB, ct.fpb) || needRebuild) {
              mem.fingerprintB = ct.fpb;
              mem.widths = buildWidthsFromColWidths(ct.fpd, mem.colWidths);
            }
            mem.lastFpd = ct.fpd.slice();
          }

          if (anyColCountChanged || anyOrderChanged) {
            removeAllTableMinWidth(cmView);
            this._overwritePackages.delete(cmView);
            invalidateOverwritePackageForFile(this, filePath);
            this.syncTableMemoryToSettings(filePath);
            this.scheduleFileSave(filePath);
          }
        }

        let completedTables = false;
        for (const ct of currentTables) {
          const key = `${filePath}::${ct.index}`;
          if (!this.tableMemory.has(key)) {
            this.tableMemory.set(key, {
              fingerprintB: ct.fpb,
              colWidths: ct.fpd.map(() => 1),
              widths: {},
              lastFpd: ct.fpd.slice()
            });
            completedTables = true;
          }
        }
        if (completedTables) {
          this.syncTableMemoryToSettings(filePath);
          this.scheduleFileSave(filePath);
          removeAllTableMinWidth(cmView);
          this._overwritePackages.delete(cmView);
          invalidateOverwritePackageForFile(this, filePath);
        }
      }

      let dormantState = this._dormantStates.get(filePath);
      if (!dormantState) {
        dormantState = { mode: 'active', dormantBaseLines: 0, accumulatedChange: 0 };
        this._dormantStates.set(filePath, dormantState);
      }
      if (rowNumbers.length === 0) {
        if (dormantState.mode === 'active') {
          dormantState.mode = 'dormant';
          dormantState.dormantBaseLines = doc.lines;
          dormantState.accumulatedChange = 0;
        } else {
          dormantState.dormantBaseLines = doc.lines;
          dormantState.accumulatedChange = 0;
        }
        dormantState.reason = 'no-tables';
      } else {
        dormantState.mode = 'active';
      }

      this._perfStats.scanCycle++;
      return rowNumbers.length;
    } finally {
      this._sourceScanBusy = false;
    }
  }

  initApplyScan(cmView, mdView) {
    if (this._applyScanStates.has(cmView)) return;
    const state = {
      mode: 'high',
      timer: null,
      emptyTableCount: -30,
      lastActiveTime: Date.now(),
      lastWinIdentity: undefined,
      _highTimer: null,
      _cleanup: null,
      _lastContentHash: null,
      stableCount: 0,
      _pendingLowMode: false,
      _lastTotalCharsForLow: 0,
      _lowModeCheckCount: 0,
      _disconnectCount: 0,
      _sizer: null, // 缓存 sizer 引用，避免 cleanupView 时 cmView.dom 已 detached 查不到
      _processing: false, // 【本轮新增】并发 tick 保护标志
    };
    this._applyScanStates.set(cmView, state);
    this._currentCmView = cmView;
    this._startApplyScanTimer(cmView, mdView);
    state._cleanup = bindScanModeTriggers(this, cmView, mdView);

    const sizer = cmView.dom.querySelector('.cm-sizer');
    if (sizer && !this._resizeObservers.has(sizer)) {
      state._sizer = sizer;
      let initialWidth = sizer.clientWidth;
      const observer = new ResizeObserver(() => {
        if (!cmView.dom.isConnected || this._isDragging) return;
        const currentWidth = sizer.clientWidth;
        if (!currentWidth || currentWidth < 100) return;
        if (Math.abs(initialWidth - currentWidth) < 2) return;
        initialWidth = currentWidth;

        const existingTimer = this._resizeDebounceTimers.get(sizer);
        if (existingTimer) window.clearTimeout(existingTimer);
        const timer = window.setTimeout(() => {
          this._resizeDebounceTimers.delete(sizer);
          if (cmView.dom.isConnected && !this._isDragging) {
            clearOverwritePackageForView(this, cmView);
            this.processEditorTables(cmView, mdView, isMainWindowLeaf(this, mdView.leaf)).catch(() => {});
          }
        }, 100);
        this._resizeDebounceTimers.set(sizer, timer);
      });
      observer.observe(sizer);
      this._resizeObservers.set(sizer, observer);
    }
  }

  _startApplyScanTimer(cmView, mdView) {
    const state = this._applyScanStates.get(cmView);
    if (!state || state.mode === 'idle') return;
    if (state.timer) clearInterval(state.timer);
    let interval = 3000;
    if (state.mode === 'high') interval = 100;
    else if (state.mode === 'normal') interval = 1000;
    else if (state.mode === 'low') interval = 3000;
    state.timer = setInterval(() => {
      if (!cmView.dom.isConnected) {
        state._disconnectCount = (state._disconnectCount || 0) + 1;
        if (state._disconnectCount >= 3) {
          this.cleanupView(cmView);
        }
        return;
      } else {
        state._disconnectCount = 0;
      }
      this._applyScanTick(cmView, mdView);
    }, interval);
  }

  // 用缓存的 sizer 引用清理；同时清空 _currentCmView。
  cleanupView(cmView) {
    this._overwritePackages.delete(cmView);
    this._sourceScanStates.delete(cmView);
    const applyState = this._applyScanStates.get(cmView);
    if (applyState) {
      if (applyState.timer) clearInterval(applyState.timer);
      if (applyState._cleanup) applyState._cleanup();
      if (applyState._highTimer) clearTimeout(applyState._highTimer);

      const sizer = applyState._sizer;
      if (sizer) {
        const observer = this._resizeObservers.get(sizer);
        if (observer) {
          observer.disconnect();
          this._resizeObservers.delete(sizer);
        }
        const timer = this._resizeDebounceTimers.get(sizer);
        if (timer) {
          clearTimeout(timer);
          this._resizeDebounceTimers.delete(sizer);
        }
      }
      this._applyScanStates.delete(cmView);
    }
    if (this._currentCmView === cmView) {
      this._currentCmView = null;
    }
  }

  _setApplyScanMode(cmView, mdView, newMode) {
    const state = this._applyScanStates.get(cmView);
    if (!state) return;

    // 【本轮修复】high → high 时只重置 _highTimer，不重建 interval。
    // 避免频繁滚动事件反复重建 interval 导致 processEditorTables 永远不执行（饥饿）。
    if (newMode === 'high' && state.mode === 'high') {
      if (state._highTimer) clearTimeout(state._highTimer);
      state._highTimer = setTimeout(() => {
        if (this._applyScanStates.has(cmView)) {
          const s = this._applyScanStates.get(cmView);
          if (s.mode === 'high') {
            this._setApplyScanMode(cmView, mdView, 'normal');
          }
        }
      }, 1000);
      return;
    }

    if (state.mode === newMode) return;

    state.mode = newMode;
    dataLog(`Apply scan mode changed to ${newMode} for ${mdView.file?.path}`);
    if (newMode === 'high' || newMode === 'idle') {
      state._pendingLowMode = false;
      state._lowModeCheckCount = 0;
    }
    if (newMode === 'idle') {
      if (state.timer) clearInterval(state.timer);
      state.timer = null;
      return;
    }
    if (newMode === 'high') {
      if (state._highTimer) clearTimeout(state._highTimer);
      state._highTimer = setTimeout(() => {
        if (this._applyScanStates.has(cmView)) {
          const s = this._applyScanStates.get(cmView);
          if (s.mode === 'high') {
            this._setApplyScanMode(cmView, mdView, 'normal');
          }
        }
      }, 1000);
    }
    this._startApplyScanTimer(cmView, mdView);
  }

  // 【本轮优化】并发 tick 保护：若上一次 tick 尚未完成（如智能初始化 500ms 等待），跳过本次。
  async _applyScanTick(cmView, mdView) {
    const state = this._applyScanStates.get(cmView);

    if (state && state._processing) {
      return;
    }
    if (state) state._processing = true;

    this._perfStats.processEditorTables++;
    try {
      await this.processEditorTables(cmView, mdView);
    } catch (e) {
      dataLog("processEditorTables error:", e);
    } finally {
      if (state) state._processing = false;
    }

    if (state && state._pendingLowMode && state.mode !== 'low') {
      const currentTotalChars = cmView.state.doc.length;
      const delta = Math.abs(currentTotalChars - state._lastTotalCharsForLow);
      if (delta < 13) {
        state._lowModeCheckCount++;
        if (state._lowModeCheckCount >= 2) {
          this._setApplyScanMode(cmView, mdView, 'low');
          state._pendingLowMode = false;
          state._lowModeCheckCount = 0;
        } else {
          state._lastTotalCharsForLow = currentTotalChars;
        }
      } else {
        state._lowModeCheckCount = 0;
        state._lastTotalCharsForLow = currentTotalChars;
      }
    }
  }

  async processEditorTables(cmView, mdView, isMainWinPassed) {
    if (this._isDragging) return;

    const filePath = mdView.file?.path;
    const isMainWin = isMainWinPassed !== undefined ? isMainWinPassed : isMainWindowLeaf(this, mdView.leaf);
    this._currentMainWin = isMainWin;
    this._currentCmView = cmView;

    if (cmView.dom.isConnected && !this._applyScanStates.has(cmView)) {
      this.initApplyScan(cmView, mdView);
    }

    const applyState = this._applyScanStates.get(cmView);
    if (applyState && filePath) {
      if (applyState.lastWinIdentity !== isMainWin) {
        securityLog(isMainWin ? "Main Window" : "New Window", "- processing:", filePath);
        applyState.lastWinIdentity = isMainWin;
      }
    } else if (!applyState && filePath) {
      securityLog(isMainWin ? "Main Window" : "New Window", "- processing:", filePath);
    }

    if (isMainWin && !this._regularModeLoaded) {
      loadRegularModeFeatures(this);
    }

    if (cmView.state.doc.lines < 3) return;

    const fullyDisabled = isPluginFullyDisabled(this, filePath);
    const tables = cmView.dom.querySelectorAll("table");

    if (fullyDisabled) {
      tables.forEach(table => {
        if (!table.hasAttribute("data-tcr")) return;
        resetTableDOM(table);
      });
      return;
    }

    const dragLocked = isDragLocked(this, filePath);
    const autoFit = shouldAutoFit(this, filePath);
    // 复用 state._sizer，避免每次都查 cmView.dom
    const editorWidth = applyState?._sizer?.clientWidth || cmView.dom.clientWidth;
    const lightMode = this.isLightMode(filePath);
    let foundTableCount = 0;

    for (const table of tables) {
      if (table.closest('.markdown-source-view') === null && table.closest('.markdown-preview-view') === null) continue;
      foundTableCount++;

      let tableIndexForDrag = -1;
      let pkg = null;

      if (lightMode) {
        const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
        if (!headerRow) continue;
        const headerCells = headerRow.querySelectorAll("th, td");
        const fpd = stableFingerprintD(table, headerCells);
        if (!fpd) continue;
        tableIndexForDrag = -1;

        if (isMainWin && !dragLocked) {
          // 【本轮修复】比对当前手柄数 vs 列数，不一致才重建手柄（处理增删列场景）
          const colCount = headerCells.length;
          const handleCount = table.querySelectorAll('.tcr-handle').length;
          if (handleCount !== colCount) {
            addHandlesToTableLight(this, table, filePath, fpd, mdView);
          }
        } else {
          removeHandlesFromTable(table);
        }

        if (this._sourceScanBusy) continue;

        pkg = await getOrComputeLightOverwritePackage(this, cmView, table, filePath, autoFit, isMainWin);
        if (!pkg) continue;
      } else {
        const tableIndex = getTableIndexFromDOM(this, cmView, table, filePath);
        if (tableIndex < 1) continue;
        tableIndexForDrag = tableIndex;

        if (isMainWin && !dragLocked) {
          // 【本轮修复】比对当前手柄数 vs 列数，不一致才重建手柄（处理增删列场景）
          const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
          if (headerRow) {
            const headerCells = headerRow.querySelectorAll("th, td");
            const colCount = headerCells.length;
            const handleCount = table.querySelectorAll('.tcr-handle').length;
            if (handleCount !== colCount) {
              const fpd = stableFingerprintD(table, headerCells);
              if (fpd) addHandlesToTable(this, table, filePath, tableIndex, fpd, mdView);
            }
          }
        } else {
          removeHandlesFromTable(table);
        }

        if (this._sourceScanBusy) continue;

        // 【本轮优化】传入当前 table，避免 getOrComputeOverwritePackage 内部重复查找
        pkg = await getOrComputeOverwritePackage(this, cmView, tableIndex, filePath, autoFit, isMainWin, table);
        if (!pkg) continue;
      }

      const { widths: displayWidths, totalFixedWidth } = pkg;

      if (!lightMode && isTableDragging(this, cmView, tableIndexForDrag)) continue;

      applyWidthsToTable(table, displayWidths, totalFixedWidth, autoFit, editorWidth);
      if (!table.hasAttribute("data-tcr")) {
        table.setAttribute("data-tcr", "1");
      }
      const lockedAttr = String(dragLocked);
      if (table.getAttribute("data-tcr-locked") !== lockedAttr) {
        table.setAttribute("data-tcr-locked", lockedAttr);
      }
    }

    if (applyState) {
      if (foundTableCount === 0) {
        applyState.emptyTableCount++;
        if (applyState.emptyTableCount >= 10 && applyState.mode !== 'idle') {
          this._setApplyScanMode(cmView, mdView, 'idle');
          applyState.emptyTableCount = 0;

          const isActiveView = this.app.workspace.activeLeaf?.view?.editor?.cm === cmView;
          if (isActiveView && filePath) {
            this._pauseSourceScanForNoVisibleTables(cmView, filePath);
          }
        }
      } else {
        applyState.emptyTableCount = 0;

        if (filePath) {
          this._resumeSourceScanFromNoVisibleTables(filePath);
        }
      }

      if (!isMainWin) {
        const content = cmView.state.doc.toString();
        const contentHash = content.length;
        const allApplied = cmView.dom.querySelectorAll("table:not([data-tcr])").length === 0;
        if (allApplied && contentHash === applyState._lastContentHash) {
          applyState.stableCount = (applyState.stableCount || 0) + 1;
        } else {
          applyState.stableCount = 0;
        }
        applyState._lastContentHash = contentHash;
        if (applyState.stableCount >= 20 && applyState.mode !== 'idle') {
          this._setApplyScanMode(cmView, mdView, 'idle');
        }
      }
    }
  }

  syncTableMemoryToSettings(filePath) {
    const memPrefix = `${filePath}::`;
    const lightPrefix = `${filePath}::light::`;
    const mode = this.isLightMode(filePath) ? "light" : "normal";
    const tables = {};

    if (mode === "light") {
      this.tableMemory.forEach((mem, key) => {
        if (key.startsWith(lightPrefix)) {
          const fpbKey = key.slice(lightPrefix.length);
          tables[fpbKey] = {
            fingerprintB: mem.fingerprintB || [],
            colWidths: mem.colWidths || [],
            widths: mem.widths || {}
          };
        }
      });
    } else {
      this.tableMemory.forEach((mem, key) => {
        if (key.startsWith(memPrefix) && !key.startsWith(lightPrefix)) {
          const indexStr = key.slice(memPrefix.length);
          tables[indexStr] = {
            fingerprintB: mem.fingerprintB || [],
            colWidths: mem.colWidths || [],
            widths: mem.widths || {}
          };
        }
      });
    }

    this.settings.columnWidths[filePath] = { mode, tables };
  }

  scheduleFileSave(filePath) {
    this._perfStats.fileSaveScheduled++;
    const existing = this.fileSaveTimers.get(filePath);
    if (existing) window.clearTimeout(existing.timer);
    const timer = window.setTimeout(() => {
      this.fileSaveTimers.delete(filePath);
      this.saveSettings();
    }, 6000);
    this.fileSaveTimers.set(filePath, { timer });
    dataLog("scheduleFileSave:", filePath, "timer set");
  }

  async releaseFileMemory(filePath) {
    const timer = this.fileSaveTimers.get(filePath);
    if (timer) {
      window.clearTimeout(timer.timer);
      this.fileSaveTimers.delete(filePath);
    }

    const memPrefix = `${filePath}::`;
    let hasData = false;
    this.tableMemory.forEach((_, key) => { if (key.startsWith(memPrefix)) hasData = true; });
    if (hasData) {
      this.syncTableMemoryToSettings(filePath);
      await this.saveSettings();
      dataLog(`releaseFileMemory: saved data for ${filePath}`);
    }

    const keysToDelete = [];
    this.tableMemory.forEach((_, key) => { if (key.startsWith(memPrefix)) keysToDelete.push(key); });
    keysToDelete.forEach(k => this.tableMemory.delete(k));
    this.orphanedTableData.delete(filePath);
    clearOverwritePackageForFile(this, filePath);
    this._rowNumbersCache.delete(filePath);
    this._migrationLoggedFiles.delete(filePath);
    this._lastDynamicInfo.delete(filePath);
    this._dormantStates.delete(filePath);
    this._missingLogged.delete(filePath);
    this._fileModes.delete(filePath);
    dataLog(`Memory released for closed file: ${filePath}`);
  }

  // 串行化 releaseFileMemory，避免并发 saveData 造成 data.json 内容交错；
  // 补齐清理所有文件级和视图级资源。
  async onunload() {
    if (this._perfInterval) {
      clearInterval(this._perfInterval);
      this._perfInterval = null;
    }

    this._pendingCloseTimers.forEach(timer => window.clearTimeout(timer));
    this._pendingCloseTimers.clear();

    this._resizeDebounceTimers.forEach(timer => window.clearTimeout(timer));
    this._resizeDebounceTimers.clear();

    this._resizeObservers.forEach(observer => observer.disconnect());
    this._resizeObservers.clear();

    const cmViews = Array.from(this._applyScanStates.keys());
    for (const cmView of cmViews) {
      this.cleanupView(cmView);
    }
    this._applyScanStates.clear();
    this._sourceScanStates.clear();

    const allFilePaths = new Set();
    this.tableMemory.forEach((_, key) => {
      const idx = key.lastIndexOf('::');
      if (idx !== -1) allFilePaths.add(key.substring(0, idx));
    });

    for (const fp of allFilePaths) {
      await this.releaseFileMemory(fp);
    }

    this.fileSaveTimers.clear();
    this.orphanedTableData.clear();
    this._overwritePackages.clear();
    this._migrationLoggedFiles.clear();
    this._lastDynamicInfo.clear();
    this._missingLogged.clear();
    this._fileModes.clear();
    this._rowNumbersCache.clear();
    this._dormantStates.clear();
    // 【本轮补齐】清空 _activeFilePaths
    this._activeFilePaths.clear();

    document.body.classList.remove("tcr-resizing");
  }

  async loadSettings() {
    const data = await this.loadData();
    const columnWidths = data?.columnWidths ?? {};
    const debugModeSetting = data?.debugMode ?? false;
    const enableAutoFit = data?.enableAutoFit ?? false;
    const enableLightMode = data?.enableLightMode ?? false;
    const lightModeThresholdWanChars = data?.lightModeThresholdWanChars ?? 30;

    const migrated = {};
    for (const key in columnWidths) {
      const oldStyleMatch = key.match(/^(.+)::(\d+)$/);
      if (oldStyleMatch) {
        const filePath = oldStyleMatch[1];
        const tableIndex = oldStyleMatch[2];
        if (!migrated[filePath]) migrated[filePath] = { mode: "normal", tables: {} };
        migrated[filePath].tables[tableIndex] = columnWidths[key];
      } else {
        const val = columnWidths[key];
        if (val && typeof val === "object" && (val.mode === "normal" || val.mode === "light") && val.tables) {
          migrated[key] = {
            mode: val.mode,
            tables: val.tables || {}
          };
        } else if (val && typeof val === "object") {
          const keys = Object.keys(val);
          const isTablesStructure = keys.length === 0 || keys.every(k => /^\d+$/.test(k));
          if (isTablesStructure) {
            migrated[key] = { mode: "normal", tables: val };
          } else {
            dataLog(`loadSettings: skipping unknown format for key ${key}`);
          }
        }
      }
    }
    this.settings = {
      columnWidths: migrated,
      minColumnWidth: data?.minColumnWidth ?? DEFAULT_SETTINGS.minColumnWidth,
      debugMode: debugModeSetting,
      enableAutoFit: enableAutoFit,
      enableLightMode: enableLightMode,
      lightModeThresholdWanChars: lightModeThresholdWanChars
    };
    debugMode = this.settings.debugMode;
    securityLog("Data loaded from disk, files:", Object.keys(this.settings.columnWidths).length);
  }

  async saveSettings() {
    await this.saveData(this.settings);
  }

  // 保留旧版实现（供已注释的阅读模式使用）
  scanTableRowNumbers(content) {
    const lines = content.split("\n");
    const rowNumbers = [];
    for (let i = 0; i < lines.length; i++) {
      const line = lines[i];
      const pipeIdx = line.indexOf('|');
      if (pipeIdx === -1) continue;
      const afterPipe = line.slice(pipeIdx + 1).trimStart();
      if (afterPipe.startsWith(':-') || afterPipe.startsWith(':--') || afterPipe.startsWith('--') || afterPipe.startsWith('---')) {
        const isNormalTable = line[0] === '|';
        rowNumbers.push({ rowNumber: i, isNormalTable });
      }
    }
    return rowNumbers;
  }

  scanTableRowNumbersFromDoc(doc) {
    const rowNumbers = [];
    let inCodeBlock = false;
    for (let i = 1; i <= doc.lines; i++) {
      const line = doc.line(i).text;

      const fenceCheck = line.replace(/^\s{0,3}/, '');
      if (fenceCheck.startsWith('```') || fenceCheck.startsWith('~~~')) {
        inCodeBlock = !inCodeBlock;
        continue;
      }

      if (inCodeBlock) continue;

      const pipeIdx = line.indexOf('|');
      if (pipeIdx === -1) continue;
      const afterPipe = line.slice(pipeIdx + 1).trimStart();
      if (afterPipe.startsWith(':-') || afterPipe.startsWith(':--') || afterPipe.startsWith('--') || afterPipe.startsWith('---')) {
        // isNormalTable 字段为将来阅读模式保留，当前未使用。
        const isNormalTable = line[0] === '|';
        rowNumbers.push({ rowNumber: i - 1, isNormalTable });
      }
    }
    return rowNumbers;
  }

  /*
  async getTableRowNumbers(filePath, expectedTableCount) {
    ...
  }
  */
};

function addHandlesToTable(plugin, table, filePath, tableIndex, fpd, mdView) {
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  if (!headerRow) return;
  const headerCells = headerRow.querySelectorAll("th, td");
  const colCount = headerCells.length;
  if (colCount === 0) return;

  let colgroup = table.querySelector("colgroup");
  if (!colgroup) {
    colgroup = document.createElement("colgroup");
    table.insertBefore(colgroup, table.firstChild);
  }

  table.querySelectorAll(".tcr-handle").forEach(h => h.remove());

  for (let i = 0; i < colCount; i++) {
    const th = headerCells[i];
    const handle = document.createElement("div");
    handle.className = "tcr-handle";
    th.appendChild(handle);

    attachDragBehavior(plugin, handle, table, i, filePath, tableIndex, fpd, false, mdView);
  }
}

function addHandlesToTableLight(plugin, table, filePath, fpd, mdView) {
  const headerRow = table.querySelector("thead tr") || table.querySelector("tr");
  if (!headerRow) return;
  const headerCells = headerRow.querySelectorAll("th, td");
  const colCount = headerCells.length;
  if (colCount === 0) return;

  let colgroup = table.querySelector("colgroup");
  if (!colgroup) {
    colgroup = document.createElement("colgroup");
    table.insertBefore(colgroup, table.firstChild);
  }

  table.querySelectorAll(".tcr-handle").forEach(h => h.remove());

  for (let i = 0; i < colCount; i++) {
    const th = headerCells[i];
    const handle = document.createElement("div");
    handle.className = "tcr-handle";
    th.appendChild(handle);

    attachDragBehavior(plugin, handle, table, i, filePath, -1, fpd, false, mdView);
  }
}

function removeHandlesFromTable(table) {
  table.querySelectorAll(".tcr-handle").forEach(h => h.remove());
}

function bindScanModeTriggers(plugin, cmView, mdView) {
  const activateHigh = () => {
    plugin._setApplyScanMode(cmView, mdView, 'high');
  };

  const wheelHandler = activateHigh;
  const scrollHandler = activateHigh;
  const pointerdownHandler = () => {
    const state = plugin._applyScanStates.get(cmView);
    if (!state) return;
    try {
      const pos = cmView.state.selection.main.head;
      const cursorLine = cmView.state.doc.lineAt(pos).number;
      const filePath = mdView.file?.path;
      if (!filePath) return;
      const rowNumbers = plugin._rowNumbersCache.get(filePath);
      if (rowNumbers) {
        const inTable = rowNumbers.some(rn => rn.rowNumber + 1 === cursorLine);
        if (inTable) {
          activateHigh();
        }
      }
    } catch (e) {}
  };

  cmView.dom.addEventListener('wheel', wheelHandler, { passive: true });
  cmView.scrollDOM.addEventListener('scroll', scrollHandler, { passive: true });
  cmView.dom.addEventListener('pointerdown', pointerdownHandler);

  return () => {
    cmView.dom.removeEventListener('wheel', wheelHandler);
    cmView.scrollDOM.removeEventListener('scroll', scrollHandler);
    cmView.dom.removeEventListener('pointerdown', pointerdownHandler);
  };
}

function setupEditorEvents(plugin) {
  plugin.registerEvent(
    plugin.app.workspace.on('editor-change', (editor, info) => {
      let mdView = info?.view;
      if (!mdView) mdView = plugin.app.workspace.getActiveViewOfType?.(import_obsidian2.MarkdownView);
      if (!mdView || !mdView.editor) return;
      const cmView = mdView.editor.cm;
      if (!cmView?.dom) return;
      if (cmView.state.doc.lines < 3) return;

      const filePath = mdView.file?.path;
      if (!filePath) return;

      plugin.maybeSwitchMode(cmView, mdView);

      if (plugin.isLightMode(filePath)) {
        requestAnimationFrame(() => {
          if (cmView.dom.isConnected) {
            plugin.processEditorTables(cmView, mdView).catch(() => {});
          }
        });
        return;
      }

      const dormantState = plugin._dormantStates.get(filePath);
      if (dormantState && dormantState.mode === 'dormant') {
        const lines = cmView.state.doc.lines;
        const delta = Math.abs(lines - dormantState.dormantBaseLines);
        dormantState.accumulatedChange += delta;
        dormantState.dormantBaseLines = lines;
        if (dormantState.accumulatedChange >= 3) {
          dormantState.accumulatedChange = 0;
          if (!plugin._sourceScanStates.has(cmView)) {
            plugin.initSourceScan(cmView, mdView, true);
          }
          requestAnimationFrame(() => {
            if (cmView.dom.isConnected) {
              plugin.performSourceScan(cmView, mdView);
            }
          });
        }
        requestAnimationFrame(() => {
          if (cmView.dom.isConnected) {
            plugin.processEditorTables(cmView, mdView).catch(() => {});
          }
        });
        return;
      }

      const applyState = plugin._applyScanStates.get(cmView);
      if (applyState) {
        if (!applyState._pendingLowMode) {
          applyState._pendingLowMode = true;
          applyState._lastTotalCharsForLow = cmView.state.doc.length;
          applyState._lowModeCheckCount = 0;
        } else {
          applyState._lastTotalCharsForLow = cmView.state.doc.length;
          applyState._lowModeCheckCount = 0;
        }
      }

      if (!plugin._sourceScanStates.has(cmView)) {
        plugin.initSourceScan(cmView, mdView, false);
      }
      requestAnimationFrame(() => {
        if (cmView.dom.isConnected) {
          plugin.performSourceScan(cmView, mdView);
        }
      });
      requestAnimationFrame(() => {
        if (cmView.dom.isConnected) {
          plugin.processEditorTables(cmView, mdView).catch(() => {});
        }
      });
    })
  );

  plugin.registerEvent(
    plugin.app.workspace.on('active-leaf-change', (leaf) => {
      if (leaf?.view?.getViewType() === 'markdown') {
        const mdView = leaf.view;
        // 只在切换、打开文件时记一笔，列宽扫描循环里不记。
        touchFileAccess(plugin, mdView.file?.path);
        let retryCount = 0;
        const maxRetries = 30;
        const tryInit = () => {
          const cmView = mdView.editor?.cm;
          if (cmView?.dom?.isConnected) {
            const isMainWin = isMainWindowLeaf(plugin, leaf);
            plugin._currentMainWin = isMainWin;
            if (cmView.state.doc.lines < 3) {
              dataLog(`Document has less than 3 lines, skip scan init for ${mdView.file?.path}`);
              return;
            }
            const filePath = mdView.file?.path;

            plugin.maybeSwitchMode(cmView, mdView);

            const dormantState = filePath ? plugin._dormantStates.get(filePath) : null;
            const isDormant = dormantState && dormantState.mode === 'dormant';

            const lightMode = filePath ? plugin.isLightMode(filePath) : false;
            if (!lightMode) {
              if (!plugin._sourceScanStates.has(cmView)) {
                plugin.initSourceScan(cmView, mdView, isDormant);
              }
            }
            if (!plugin._applyScanStates.has(cmView)) {
              plugin.initApplyScan(cmView, mdView);
            }
            plugin._setApplyScanMode(cmView, mdView, 'high');
            plugin.processEditorTables(cmView, mdView, isMainWin).catch(() => {});

            plugin.app.workspace.getLeavesOfType('markdown').forEach(otherLeaf => {
              if (otherLeaf !== leaf && otherLeaf.view?.editor?.cm) {
                const otherCm = otherLeaf.view.editor.cm;
                if (plugin._applyScanStates.has(otherCm)) {
                  const otherState = plugin._applyScanStates.get(otherCm);
                  if (otherState.mode === 'high' || otherState.mode === 'normal') {
                    plugin._setApplyScanMode(otherCm, otherLeaf.view, 'low');
                  }
                }
              }
            });
          } else if (retryCount < maxRetries && leaf.view === mdView) {
            retryCount++;
            setTimeout(tryInit, 100);
          }
        };
        tryInit();
      }
    })
  );
}

function loadRegularModeFeatures(plugin) {
  if (plugin._regularModeLoaded) return;
  plugin._regularModeLoaded = true;
  securityLog("Regular mode features loaded");

  plugin._activeFilePaths = new Set();
  plugin.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
    if (isMainWindowLeaf(plugin, leaf)) {
      const view = leaf.view;
      if (view?.file) plugin._activeFilePaths.add(view.file.path);
    }
  });

  // 在当前标签页里替换打开文件时不一定触发 active-leaf-change，补一条 file-open 专用于压访问栈。
  plugin.registerEvent(
    plugin.app.workspace.on('file-open', (file) => {
      if (file) touchFileAccess(plugin, file.path);
    })
  );

  plugin.registerEvent(
    plugin.app.workspace.on('active-leaf-change', () => {
      if (!plugin._regularModeLoaded) return;
      const newPaths = new Set();
      plugin.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
        if (isMainWindowLeaf(plugin, leaf)) {
          const view = leaf.view;
          if (view?.file) newPaths.add(view.file.path);
        }
      });

      const closedPaths = new Set([...plugin._activeFilePaths].filter(p => !newPaths.has(p)));
      closedPaths.forEach(filePath => {
        const existingTimer = plugin._pendingCloseTimers.get(filePath);
        if (existingTimer) window.clearTimeout(existingTimer);
        const timer = window.setTimeout(() => {
          plugin._pendingCloseTimers.delete(filePath);
          const currentPaths = new Set();
          plugin.app.workspace.getLeavesOfType('markdown').forEach(leaf => {
            if (isMainWindowLeaf(plugin, leaf)) {
              const view = leaf.view;
              if (view?.file) currentPaths.add(view.file.path);
            }
          });
          if (!currentPaths.has(filePath)) {
            plugin.releaseFileMemory(filePath);
          }
        }, 3000);
        plugin._pendingCloseTimers.set(filePath, timer);
      });

      for (const [fp, timer] of plugin._pendingCloseTimers.entries()) {
        if (newPaths.has(fp)) {
          window.clearTimeout(timer);
          plugin._pendingCloseTimers.delete(fp);
        }
      }
      plugin._activeFilePaths = newPaths;
    })
  );
}

function startSidebarTableObserver(plugin) {
  const processSidebarTables = (root) => {
    const tables = root.querySelectorAll ? Array.from(root.querySelectorAll('table')) : [];
    tables.forEach(table => {
      if (table.hasAttribute("data-tcr")) return;
      if (table.closest('.markdown-source-view') || table.closest('.markdown-preview-view')) return;
      const viewContent = table.closest('.view-content');
      if (viewContent) {
        applyWidthsToTable(table, [], 0, false, 0);
      }
    });
  };
  processSidebarTables(document.body);
  // 【本轮优化】只处理新添加到 DOM 的元素，不再递归处理 mutation.target
  // 因为 target 的子树的任何变化都会在 addedNodes 里体现，避免无谓的全量查询
  const observer = new MutationObserver((mutations) => {
    for (const mutation of mutations) {
      for (const node of mutation.addedNodes) {
        if (node.nodeType === Node.ELEMENT_NODE) {
          processSidebarTables(node);
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true });
  plugin.register(() => observer.disconnect());
}

var TableResizeSettingTab = class extends import_obsidian2.PluginSettingTab {
  constructor(app, plugin) {
    super(app, plugin);
    this.plugin = plugin;
  }
  display() {
    const { containerEl } = this;
    containerEl.empty();
    containerEl.addClass('tcr-setting-tab');

    const headingSetting = new import_obsidian2.Setting(containerEl).setName("软件设置").setHeading();
    if (headingSetting.settingEl) {
      headingSetting.settingEl.addClass('tcr-setting-heading');
    }

    const classDescWrapper = containerEl.createDiv({ cls: 'tcr-setting-desc setting-item-description' });
    classDescWrapper.createEl('div', {
      text: '在 Markdown 文件的 frontmatter 中通过 cssclasses 字段控制插件对单个文档的行为：'
    });

    const classList = classDescWrapper.createEl('ul', { cls: 'tcr-setting-class-list' });

    const classItems = [
      ['无标记', '插件正常工作。列宽可拖拽调整并保存到本地。'],
      ['"0"', '完全禁用插件。表格恢复 Obsidian 原生渲染，不应用任何列宽，不显示拖拽手柄。'],
      ['"1"', '启用自适应铺满。表格最后一列自动扩展，填满编辑区剩余空间。'],
      ['"2"', '仅禁止拖拽。列宽正常应用，手柄正常显示，但无法拖动调整（防误触）。'],
      ['"0" + "1"', '"0" 降级为仅禁止拖拽，同时启用自适应铺满。'],
      ['"0" + "2"', '"0" 降级为仅禁止拖拽，效果等同单独的 "2"。'],
    ];
    classItems.forEach(([key, desc]) => {
      const li = classList.createEl('li');
      const b = li.createEl('b');
      b.textContent = key;
      li.createEl('span', { text: '：' + desc });
    });

    new import_obsidian2.Setting(containerEl)
      .setName("最小列宽")
      .setDesc("拖动调整列宽时的最小宽度限制（像素）。")
      .addText(text => text
        .setPlaceholder("50")
        .setValue(String(this.plugin.settings.minColumnWidth))
        .onChange(async (value) => {
          const num = parseInt(value, 10);
          if (!isNaN(num) && num > 0) {
            this.plugin.settings.minColumnWidth = num;
            await this.plugin.saveSettings();
          }
        }));

    new import_obsidian2.Setting(containerEl)
      .setName("启用自适应铺满")
      .setDesc("全局自动扩展最后一列以填满编辑器宽度。可在文件 frontmatter 的 cssclasses 中添加 \"1\" 单独开启。")
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.enableAutoFit)
        .onChange(async (value) => {
          this.plugin.settings.enableAutoFit = value;
          await this.plugin.saveSettings();
        }));

    const lightModeSetting = new import_obsidian2.Setting(containerEl)
      .setName("轻量模式");
    const descLines = [
      '开启后强制使用轻量模式；无论开关状态如何，当文档字符数超过下方阈值时也会自动启用。',
      '轻量模式将停止源码扫描，仅依靠表格标题的指纹匹配列宽数据。',
      '代价是同一文档中标题相同的表格将共享同一份列宽（无法分别独立调整）。',
      '阈值单位为万字符，范围 30–500，默认 30。'
    ];
    lightModeSetting.descEl.empty();
    descLines.forEach(line => {
      lightModeSetting.descEl.createEl('div', { cls: 'tcr-setting-desc-line', text: line });
    });
    lightModeSetting.addText(text => text
      .setPlaceholder("30")
      .setValue(String(this.plugin.settings.lightModeThresholdWanChars))
      .onChange(async (value) => {
        const num = parseInt(value, 10);
        if (!isNaN(num) && num >= 30 && num <= 500) {
          this.plugin.settings.lightModeThresholdWanChars = num;
          await this.plugin.saveSettings();
        }
      }));
    lightModeSetting.addToggle(toggle => toggle
      .setValue(this.plugin.settings.enableLightMode)
      .onChange(async (value) => {
        this.plugin.settings.enableLightMode = value;
        await this.plugin.saveSettings();
      }));

    const dataManageSetting = new import_obsidian2.Setting(containerEl)
      .setName("列宽数据管理")
      .setDesc("管理本地保存的列宽数据。清理无效数据会删除已不存在文件的列宽记录，并对轻量模式的文件逐个做一次源码扫描校正：以分隔行得到的真实表头为准，删掉轻量模式攒下的对不上的指纹条目。两个操作均需二次确认。")
      .addButton(btn => btn
        .setButtonText("清理无效数据")
        .onClick(async () => {
          const invalid = this.plugin.scanInvalidColumnWidths();
          const lightFiles = Object.keys(this.plugin.settings.columnWidths).filter(f => {
            const e = this.plugin.settings.columnWidths[f];
            return e && e.mode === "light" && e.tables && Object.keys(e.tables).length > 0;
          });
          if (invalid.length === 0 && lightFiles.length === 0) {
            new ConfirmModal(
              this.app,
              "无可清理项",
              "当前 data 中既没有指向已不存在文件的列宽数据，也没有需要校正的轻量模式记录，无需清理。",
              () => {}
            ).open();
            return;
          }
          const parts = [];
          if (invalid.length > 0) parts.push(`${invalid.length} 个已不存在文件的记录`);
          if (lightFiles.length > 0) parts.push(`${lightFiles.length} 个轻量模式文件的表头指纹校正`);
          new ConfirmModal(
            this.app,
            "确认清理无效列宽数据",
            `将被处理：${parts.join("，")}。校正会逐个读取这些文件的源码、按分隔行确定真实存在的表格与表头，删除轻量模式里对不上号的指纹条目，常规模式的序号记录不受影响。`,
            async () => {
              const n = await this.plugin.cleanInvalidColumnWidths(invalid);
              const rec = await this.plugin.reconcileLightEntriesBySourceScan();
              new import_obsidian2.Notice(
                `已删除 ${n} 个失效文件记录；校正 ${rec.scanned} 个轻量模式文件，删掉 ${rec.removed} 条对不上源码表头的指纹`,
                6000
              );
            },
            invalid
          ).open();
        }))
      .addButton(btn => btn
        .setButtonText("重置全部")
        .setWarning()
        .onClick(() => {
          const count = Object.keys(this.plugin.settings.columnWidths).length;
          new ConfirmModal(
            this.app,
            "确认重置所有列宽",
            `将清除所有文件的列宽数据，涉及 ${count} 个文件。此操作不可撤销，所有表格将恢复默认宽度。`,
            async () => {
              this.plugin.settings.columnWidths = {};
              this.plugin.tableMemory.clear();
              this.plugin._overwritePackages.clear();
              this.plugin._fileModes.clear();
              await this.plugin.saveSettings();
              new import_obsidian2.Notice(`已重置所有列宽数据`, 4000);
            }
          ).open();
        }));
    dataManageSetting.settingEl.addClass("tcr-button-row-control");

    new import_obsidian2.Setting(containerEl)
      .setName("调试模式")
      .setDesc("开启后在控制台输出详细调试信息。")
      .addToggle(toggle => toggle
        .setValue(this.plugin.settings.debugMode)
        .onChange(async (value) => {
          this.plugin.settings.debugMode = value;
          debugMode = value;
          await this.plugin.saveSettings();
        }));
  }
};
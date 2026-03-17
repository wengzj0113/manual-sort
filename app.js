const STORAGE_KEYS = {
  grades: "battery-sorting-grades",
  config: "battery-sorting-config",
  history: "battery-sorting-history",
};

const PRESET_ENDPOINTS = {
  "18": "http://172.16.9.249:8083/api/v2/FX/getBatteryListData",
  "21": "http://172.16.9.249:8081/api/v2/FX/getBatteryListData",
};

const PRESET_LOCATION_CODES = {
  "18": "SORT_003",
  "21": "SORT_001",
};

const DEFAULT_GRADES = [
  { name: "A级", min: 2500, max: 2600 },
  { name: "B级", min: 2300, max: 2400 },
];

const elements = {
  endpointPreset: document.getElementById("endpointPreset"),
  endpointUrl: document.getElementById("endpointUrl"),
  systemCode: document.getElementById("systemCode"),
  locationCode: document.getElementById("locationCode"),
  batteryCode: document.getElementById("batteryCode"),
  queryButton: document.getElementById("queryButton"),
  useDemoButton: document.getElementById("useDemoButton"),
  addGradeButton: document.getElementById("addGradeButton"),
  saveGradesButton: document.getElementById("saveGradesButton"),
  gradeTableBody: document.getElementById("gradeTableBody"),
  gradeValidation: document.getElementById("gradeValidation"),
  requestStatus: document.getElementById("requestStatus"),
  resultTable: document.getElementById("resultTable"),
  resultTableBody: document.getElementById("resultTableBody"),
  emptyState: document.getElementById("emptyState"),
  summaryCard: document.getElementById("summaryCard"),
  gradeRowTemplate: document.getElementById("gradeRowTemplate"),
  toast: document.getElementById("toast"),
  clearHistoryButton: document.getElementById("clearHistoryButton"),
};

let toastTimer = null;

init();

function init() {
  bindEvents();
  restoreConfig();
  renderGradeRows(loadGrades());
  validateGradeRows();
  renderHistoryResults(loadHistory());
  focusBatteryCodeInput();
}

function bindEvents() {
  elements.endpointPreset.addEventListener("change", handlePresetChange);
  elements.batteryCode.addEventListener("keydown", handleBatteryCodeKeydown);
  elements.addGradeButton.addEventListener("click", () => {
    addGradeRow();
    validateGradeRows();
  });
  elements.saveGradesButton.addEventListener("click", handleSaveGrades);
  elements.queryButton.addEventListener("click", handleQuery);
  elements.useDemoButton.addEventListener("click", fillDemoData);
  elements.clearHistoryButton.addEventListener("click", clearHistory);
}

function handlePresetChange() {
  const preset = elements.endpointPreset.value;
  if (preset === "custom") {
    return;
  }

  elements.endpointUrl.value = PRESET_ENDPOINTS[preset];
  elements.locationCode.value = PRESET_LOCATION_CODES[preset] || "";
  persistConfig();
}

function restoreConfig() {
  const saved = readJson(STORAGE_KEYS.config, {});
  const preset = saved.endpointPreset || "18";
  elements.endpointPreset.value = preset;
  elements.endpointUrl.value = saved.endpointUrl || PRESET_ENDPOINTS[preset] || "";
  elements.systemCode.value = saved.systemCode || "asiekklielsikddd";
  elements.locationCode.value = saved.locationCode || PRESET_LOCATION_CODES[preset] || "SORT_003";
  elements.batteryCode.value = saved.batteryCode || getFirstSavedBatteryCode(saved.batteryCodes);
}

function loadGrades() {
  const grades = readJson(STORAGE_KEYS.grades, DEFAULT_GRADES);
  if (!Array.isArray(grades) || grades.length === 0) {
    return DEFAULT_GRADES;
  }

  return grades;
}

function loadHistory() {
  const history = readJson(STORAGE_KEYS.history, []);
  if (!Array.isArray(history)) {
    return [];
  }

  return history.map((item) => ({
    ...item,
    queryTimeText: item.queryTimeText || formatDateTime(item.queryTime),
    cap: item.cap === null || item.cap === undefined || item.cap === "" ? null : Number(item.cap),
  }));
}

function readJson(key, fallback) {
  try {
    const raw = localStorage.getItem(key);
    return raw ? JSON.parse(raw) : fallback;
  } catch (error) {
    return fallback;
  }
}

function renderGradeRows(grades) {
  elements.gradeTableBody.innerHTML = "";
  grades.forEach((grade) => addGradeRow(grade));
}

function addGradeRow(grade = { name: "", min: "", max: "" }) {
  const fragment = elements.gradeRowTemplate.content.cloneNode(true);
  const row = fragment.querySelector("tr");

  row.querySelector(".grade-name").value = grade.name ?? "";
  row.querySelector(".grade-min").value = grade.min ?? "";
  row.querySelector(".grade-max").value = grade.max ?? "";

  row.querySelectorAll("input").forEach((input) => {
    input.addEventListener("input", validateGradeRows);
  });

  row.querySelector(".delete-grade-button").addEventListener("click", () => {
    row.remove();
    validateGradeRows();
  });

  elements.gradeTableBody.appendChild(fragment);
}

function collectGrades() {
  return Array.from(elements.gradeTableBody.querySelectorAll("tr")).map((row) => ({
    name: row.querySelector(".grade-name").value.trim(),
    min: Number(row.querySelector(".grade-min").value),
    max: Number(row.querySelector(".grade-max").value),
  }));
}

function validateGradeRows() {
  const grades = collectGrades();

  if (grades.length === 0) {
    elements.gradeValidation.textContent = "请至少添加一个分选级别。";
    elements.gradeValidation.style.color = "var(--warning-text)";
    return false;
  }

  for (const grade of grades) {
    if (!grade.name) {
      setGradeValidation("级别名称不能为空。", true);
      return false;
    }

    if (!Number.isFinite(grade.min) || !Number.isFinite(grade.max)) {
      setGradeValidation("请为每个级别填写完整的最小容量和最大容量。", true);
      return false;
    }

    if (grade.min > grade.max) {
      setGradeValidation(`级别 ${grade.name} 的最小容量不能大于最大容量。`, true);
      return false;
    }
  }

  const sortedGrades = [...grades].sort((a, b) => a.min - b.min);
  for (let i = 1; i < sortedGrades.length; i += 1) {
    const previous = sortedGrades[i - 1];
    const current = sortedGrades[i];
    if (current.min <= previous.max) {
      setGradeValidation(`级别 ${previous.name} 与 ${current.name} 的区间重叠，请调整。`, true);
      return false;
    }
  }

  setGradeValidation("分选区间校验通过，可以保存和使用。", false);
  return true;
}

function setGradeValidation(message, isError) {
  elements.gradeValidation.textContent = message;
  elements.gradeValidation.style.color = isError ? "var(--danger)" : "var(--success-text)";
}

function handleSaveGrades() {
  if (!validateGradeRows()) {
    return;
  }

  const grades = collectGrades();
  localStorage.setItem(STORAGE_KEYS.grades, JSON.stringify(grades));
  setGradeValidation("分选级别已保存到本地浏览器。", false);
  persistConfig();
}

function persistConfig() {
  const data = {
    endpointPreset: elements.endpointPreset.value,
    endpointUrl: elements.endpointUrl.value.trim(),
    systemCode: elements.systemCode.value.trim(),
    locationCode: elements.locationCode.value.trim(),
    batteryCode: elements.batteryCode.value.trim(),
  };

  localStorage.setItem(STORAGE_KEYS.config, JSON.stringify(data));
}

function fillDemoData() {
  elements.endpointPreset.value = "18";
  elements.endpointUrl.value = PRESET_ENDPOINTS["18"];
  elements.systemCode.value = "asiekklielsikddd";
  elements.locationCode.value = "SORT_003";
  elements.batteryCode.value = "b0001";
  persistConfig();
  elements.requestStatus.textContent = "示例数据已填入，可直接修改后查询。";
}

function handleBatteryCodeKeydown(event) {
  if (event.key !== "Enter") {
    return;
  }

  event.preventDefault();
  handleQuery({ triggeredByScan: true });
}

function parseBatteryData() {
  const batteryCode = elements.batteryCode.value.trim();
  return batteryCode ? [{ batteryCode }] : [];
}

async function handleQuery(options = {}) {
  const { triggeredByScan = false } = options;

  if (!validateGradeRows()) {
    elements.requestStatus.textContent = "请先修正分选级别配置。";
    elements.requestStatus.style.color = "var(--danger)";
    return;
  }

  const endpointUrl = elements.endpointUrl.value.trim();
  const systemCode = elements.systemCode.value.trim();
  const locationCode = elements.locationCode.value.trim();
  const batteryData = parseBatteryData();

  if (!endpointUrl || !systemCode || !locationCode) {
    setRequestStatus("请完整填写接口地址、系统编号和设备编号。", true);
    return;
  }

  if (batteryData.length === 0) {
    setRequestStatus("请至少输入一个电芯条码。", true);
    return;
  }

  persistConfig();

  const requestBody = {
    endpointUrl,
    systemCode,
    locationCode,
    batteryData,
  };

  elements.queryButton.disabled = true;
  setRequestStatus("正在调用接口，请稍候...", false);

  try {
    const response = await fetch("/api/query-batteries", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify(requestBody),
    });

    if (!response.ok) {
      throw new Error(`接口返回状态码 ${response.status}`);
    }

    const data = await response.json();
    if (data.code !== 1) {
      throw new Error(data.msg || "接口返回失败");
    }

    const records = data.OCVData || [];
    const grades = collectGrades();
    const historyRecords = normalizeRecords(records, grades);
    appendHistory(historyRecords);
    renderHistoryResults(loadHistory());
    showScanToast(historyRecords);
    setRequestStatus(`查询成功，共返回 ${Array.isArray(data.OCVData) ? data.OCVData.length : 0} 条数据。`, false);

    if (triggeredByScan) {
      elements.batteryCode.value = "";
      persistConfig();
      focusBatteryCodeInput();
    }
  } catch (error) {
    setRequestStatus(`查询失败：${error.message}`, true);
  } finally {
    elements.queryButton.disabled = false;
  }
}

function setRequestStatus(message, isError) {
  elements.requestStatus.textContent = message;
  elements.requestStatus.style.color = isError ? "var(--danger)" : "var(--muted)";
}

function renderHistoryResults(records) {
  elements.resultTableBody.innerHTML = "";

  records.forEach((item) => {
    const row = document.createElement("tr");
    const exists = item.batteryType === "1";
    const gradeTagClass = item.grade ? "tag-success" : "tag-warning";
    const gradeLabel = item.grade ? item.grade.name : "未命中";

    row.innerHTML = `
      <td>${escapeHtml(item.queryTimeText || "-")}</td>
      <td>${escapeHtml(item.batteryCode)}</td>
      <td><span class="tag ${exists ? "tag-success" : "tag-warning"}">${exists ? "存在" : "不存在"}</span></td>
      <td>${item.cap === null ? "-" : formatNumber(item.cap)}</td>
      <td>${item.vol}</td>
      <td>${item.iR}</td>
      <td>${item.kValue}</td>
      <td><span class="tag ${gradeTagClass}">${escapeHtml(gradeLabel)}</span></td>
    `;

    elements.resultTableBody.appendChild(row);
  });

  renderSummary(records);
  elements.resultTable.classList.toggle("hidden", records.length === 0);
  elements.summaryCard.classList.toggle("hidden", records.length === 0);
  elements.emptyState.classList.toggle("hidden", records.length !== 0);
}

function renderSummary(records) {
  const matchedCount = records.filter((item) => item.grade).length;
  const firstMatched = records.find((item) => item.grade);
  const avgCap = calculateAverage(
    records
      .map((item) => Number(item.cap))
      .filter((item) => Number.isFinite(item))
  );

  elements.summaryCard.innerHTML = `
    <div class="summary-item">
      <span>返回记录数</span>
      <strong>${records.length}</strong>
    </div>
    <div class="summary-item">
      <span>命中等级数量</span>
      <strong>${matchedCount}</strong>
    </div>
    <div class="summary-item">
      <span>平均容量</span>
      <strong>${avgCap ?? "-"}</strong>
    </div>
    <div class="summary-item ${firstMatched ? "" : "warning"}">
      <span>首个命中等级</span>
      <strong>${firstMatched?.grade?.name || "暂无"}</strong>
    </div>
  `;
}

function showScanToast(records) {
  const firstRecord = Array.isArray(records) ? records[0] : null;
  if (!firstRecord) {
    showToast("未查询到数据", "请检查电芯条码或上游接口返回");
    return;
  }

  const statusText = String(firstRecord.batteryType ?? "") === "1" ? "电芯存在" : "电芯不存在";
  const gradeText = firstRecord.grade ? `${firstRecord.grade.name}` : "未命中等级";
  const detailText = `${firstRecord.batteryCode || "-"} | 容量 ${firstRecord.cap === null ? "-" : formatNumber(firstRecord.cap)} | ${statusText}`;
  showToast(gradeText, detailText);
}

function matchGrade(capacity, grades) {
  if (!Number.isFinite(capacity)) {
    return null;
  }

  return grades.find((grade) => capacity >= grade.min && capacity <= grade.max) || null;
}

function calculateAverage(values) {
  if (values.length === 0) {
    return null;
  }

  const total = values.reduce((sum, value) => sum + value, 0);
  return formatNumber(total / values.length);
}

function formatNumber(value) {
  const number = Number(value);
  return Number.isFinite(number) ? number.toFixed(2) : "-";
}

function escapeHtml(text) {
  return String(text)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function showToast(title, detail) {
  if (toastTimer) {
    clearTimeout(toastTimer);
  }

  elements.toast.innerHTML = `${escapeHtml(title)}<small>${escapeHtml(detail)}</small>`;
  elements.toast.classList.remove("hidden");

  toastTimer = setTimeout(() => {
    elements.toast.classList.add("hidden");
  }, 3500);
}

function normalizeRecords(records, grades) {
  const queryTime = new Date();
  const queryTimeText = formatDateTime(queryTime);

  return records.map((record) => {
    const capacity = Number(record.cap);
    return {
      queryTime: queryTime.toISOString(),
      queryTimeText,
      batteryCode: record.batteryCode || "-",
      batteryType: String(record.batteryType ?? ""),
      vol: formatNumber(record.vol),
      cap: Number.isFinite(capacity) ? capacity : null,
      iR: formatNumber(record.iR),
      kValue: formatNumber(record.kValue),
      grade: matchGrade(capacity, grades),
    };
  });
}

function appendHistory(records) {
  if (!Array.isArray(records) || records.length === 0) {
    return;
  }

  const history = loadHistory();
  const nextHistory = [...records, ...history].slice(0, 500);
  localStorage.setItem(STORAGE_KEYS.history, JSON.stringify(nextHistory));
}

function clearHistory() {
  localStorage.removeItem(STORAGE_KEYS.history);
  renderHistoryResults([]);
  setRequestStatus("本地历史已清空。", false);
  focusBatteryCodeInput();
}

function focusBatteryCodeInput() {
  elements.batteryCode.focus();
}

function formatDateTime(value) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "-";
  }

  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  const hours = String(date.getHours()).padStart(2, "0");
  const minutes = String(date.getMinutes()).padStart(2, "0");
  const seconds = String(date.getSeconds()).padStart(2, "0");
  return `${year}-${month}-${day} ${hours}:${minutes}:${seconds}`;
}

function getFirstSavedBatteryCode(savedBatteryCodes) {
  if (!savedBatteryCodes) {
    return "";
  }

  return String(savedBatteryCodes)
    .split(/[\n,，]/)
    .map((item) => item.trim())
    .find(Boolean) || "";
}

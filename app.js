import { readTable, coefficient } from "./csv.js";

const byId = id => document.getElementById(id);
const put = (id, text) => { byId(id).textContent = text; };
const litres = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const precise = new Intl.NumberFormat("ko-KR", { maximumSignificantDigits: 15 });
const displayedProduct = new Intl.NumberFormat("ko-KR", { minimumFractionDigits: 1, maximumFractionDigits: 12 });
const emptyValue = "—";
const components = [
  { key: "green", column: "녹색_L_kg" },
  { key: "blue", column: "청색_L_kg" },
  { key: "grey", column: "회색_L_kg" },
];
const foodColumns = ["품목명", "생산지역", ...components.map(c => c.column), "원문단위", "발표연도", "산정범위", "자료명", "표쪽", "출처URL"];
const productColumns = ["회사", "모델명", "인증연도", "기준단위", "인증값", "지표단위", "자료명", "출처URL", "수치표URL"];
let foods = [];
let products = [];

function externalLink(id, url) {
  const anchor = byId(id);
  try {
    const parsed = new URL(url);
    if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
    anchor.href = parsed.href;
    anchor.hidden = false;
  } catch {
    anchor.removeAttribute("href");
    anchor.hidden = true;
  }
}

function setOptions(id, rows, label, first = 0) {
  const select = byId(id);
  select.replaceChildren(...rows.map((row, index) => new Option(label(row), String(index))));
  select.selectedIndex = Math.max(first, 0);
  select.disabled = false;
}

function inputError(id, messageId, message) {
  byId(id).setAttribute("aria-invalid", String(Boolean(message)));
  put(messageId, message);
}

function showFood() {
  const item = foods[byId("food-select").selectedIndex];
  if (!item) return;
  put("food-scope", item["산정범위"]);
  put("food-source-name", item["자료명"]);
  put("food-region-year", item["생산지역"] + " · " + item["발표연도"]);
  put("food-locator", item["원문단위"] + " · " + item["표쪽"]);
  externalLink("food-link", item["출처URL"]);

  const grams = byId("mass").valueAsNumber;
  const kg = grams / 1000;
  const validMass = Number.isFinite(grams) && grams >= 0;
  const hasBoth = item.green !== null && item.blue !== null;
  const subtotal = hasBoth ? kg * item.green + kg * item.blue : null;
  const overflow = validMass && (components.some(c => item[c.key] !== null && !Number.isFinite(kg * item[c.key]))
    || (hasBoth && !Number.isFinite(subtotal)));
  const valid = validMass && !overflow;
  inputError("mass", "mass-error", !validMass ? "0 이상의 조리 전 중량을 입력해 주세요." : overflow ? "계산 가능한 범위의 중량을 입력해 주세요." : "");

  const totalText = !valid ? emptyValue : hasBoth ? litres.format(subtotal) : "산정 불가";
  put("food-total", totalText);
  byId("food-total").classList.toggle("word", valid && !hasBoth);
  byId("food-total-unit").hidden = !valid || !hasBoth;

  for (const { key } of components) {
    const factor = item[key];
    const missing = factor === null;
    const result = !valid ? emptyValue : missing ? "미산정" : litres.format(kg * factor) + " L";
    put(key + "-result", result);
    byId(key + "-result").classList.toggle("missing", missing && valid);
    const expression = !valid ? emptyValue : missing ? "미산정" :
      precise.format(grams) + " g → " + precise.format(kg) + " kg × " + precise.format(factor) + " L/kg = " + result;
    put(key + "-equation", expression);
  }
  const showBar = valid && hasBoth && subtotal > 0;
  const greenPercent = showBar ? 100 * ((kg * item.green) / subtotal) : 0;
  byId("green-segment").style.width = greenPercent + "%";
  byId("blue-segment").style.width = (showBar ? 100 - greenPercent : 0) + "%";
}

function showProduct() {
  const item = products[byId("product-select").selectedIndex];
  if (!item) return;
  const basis = item["기준단위"];
  const unit = item["지표단위"];
  const factor = item.factor;
  const sourceValue = factor === null ? "미산정" : precise.format(factor) + " " + unit + "/" + basis;
  put("product-model", item["회사"] + " · " + item["모델명"]);
  put("product-source-name", item["자료명"]);
  put("product-year", item["인증연도"] + "년");
  put("product-factor", sourceValue);
  externalLink("product-link", item["출처URL"]);
  externalLink("product-table-link", item["수치표URL"]);

  const countable = basis === "개";
  const input = byId("quantity");
  input.disabled = !countable;
  const count = input.valueAsNumber;
  const valid = Number.isSafeInteger(count) && count >= 0;
  let totalText = emptyValue;
  let resultUnit = "";
  let expression = emptyValue;
  let message = "";
  if (!countable) {
    totalText = "자료 조회용";
    expression = "이 자료의 기준 단위는 ‘" + basis + "’입니다. 원문 인증값은 " + sourceValue + "입니다.";
  } else if (!valid) {
    message = "제품 수량은 0 이상의 정수로 입력해 주세요.";
  } else if (factor === null) {
    totalText = "미산정";
    expression = "원자료에 제품당 인증값이 없습니다.";
  } else if (!Number.isFinite(count * factor)) {
    message = "계산 가능한 범위의 수량을 입력해 주세요.";
  } else {
    totalText = displayedProduct.format(count * factor);
    resultUnit = unit;
    expression = item["인증연도"] + "년 인증값 " + sourceValue + " × " + precise.format(count) + "개";
  }
  put("product-total", totalText);
  byId("product-total").classList.toggle("word", !countable || totalText === "미산정");
  put("product-total-unit", resultUnit);
  put("product-equation", expression);
  inputError("quantity", "quantity-error", message);
}

async function loadFoods() {
  try {
    const raw = await readTable("./data/foods.csv", foodColumns);
    const names = new Map();
    foods = raw.map(row => {
      names.set(row["품목명"], (names.get(row["품목명"]) ?? 0) + 1);
      const item = { ...row };
      for (const { key, column } of components) item[key] = coefficient(row[column], row["품목명"] + " " + column);
      return item;
    });
    setOptions("food-select", foods, row => names.get(row["품목명"]) === 1 ? row["품목명"] :
      [row["품목명"], row["자료명"], row["발표연도"], row["생산지역"]].join(" · "),
      foods.findIndex(row => row["품목명"] === "무"));
    showFood();
    byId("food-load").hidden = true;
  } catch (error) {
    put("food-load", "식재료 CSV를 읽지 못했습니다. " + error.message);
  }
}

async function loadProducts() {
  try {
    const raw = await readTable("./data/products.csv", productColumns);
    products = raw.map(row => ({ ...row, factor: coefficient(row["인증값"], row["모델명"]) }));
    setOptions("product-select", products, row => row["회사"] + " · " + row["모델명"]);
    showProduct();
    byId("product-load").hidden = true;
  } catch (error) {
    put("product-load", "제품 CSV를 읽지 못했습니다. " + error.message);
  }
}

const tabs = [byId("tab-food"), byId("tab-industry")];
function activate(index) {
  tabs.forEach((tab, i) => {
    const active = i === index;
    tab.setAttribute("aria-selected", String(active));
    tab.tabIndex = active ? 0 : -1;
    byId(tab.getAttribute("aria-controls")).hidden = !active;
  });
  put("intro", index === 0 ? "식재료의 중량을 바꾸며 국내 재배 단계에서 소비된 물의 양을 살펴보세요." :
    "제품 수량에 해당하는 인증값을 구하고, 국내 사업장 전체의 연간 물수지를 검산해 보세요.");
}
tabs.forEach((tab, i) => {
  tab.addEventListener("click", () => activate(i));
  tab.addEventListener("keydown", event => {
    const target = { ArrowRight: 1 - i, ArrowLeft: 1 - i, Home: 0, End: 1 }[event.key];
    if (target === undefined) return;
    event.preventDefault();
    activate(target);
    tabs[target].focus();
  });
});

function resetFeedback() {
  put("balance-feedback", "");
  byId("balance-guess").removeAttribute("aria-invalid");
}
byId("balance-guess").addEventListener("input", resetFeedback);
byId("balance-form").addEventListener("submit", event => {
  event.preventDefault();
  const value = byId("balance-guess").value.trim();
  const valid = /^(?:\d+|\d{1,3}(?:,\d{3})+)(?:\.\d+)?$/.test(value);
  const readValue = id => Number(byId(id).textContent.replaceAll(",", ""));
  const withdrawal = readValue("withdrawn");
  const discharge = readValue("discharged");
  const difference = withdrawal - discharge;
  const correct = valid && Number(value.replaceAll(",", "")) === difference;
  const equation = precise.format(withdrawal) + " − " + precise.format(discharge) + " = " + precise.format(difference) + "천 m³/년";
  const matchesReport = difference === readValue("reported-consumption");
  const message = !valid ? "0 이상의 소비량을 숫자로 입력해 주세요." : correct ?
    equation + "입니다. " + (matchesReport ? "공시 소비량과 일치합니다." : "공시 소비량과 차이가 있습니다.") :
    "공시 소비량과 다릅니다. 단위를 유지한 채 취수량에서 방류량을 빼 보세요.";
  byId("balance-feedback").dataset.state = correct ? "success" : "error";
  byId("balance-guess").setAttribute("aria-invalid", String(!valid));
  put("balance-feedback", message);
});
byId("food-select").addEventListener("change", showFood);
byId("mass").addEventListener("input", showFood);
byId("product-select").addEventListener("change", showProduct);
byId("quantity").addEventListener("input", showProduct);
loadFoods();
loadProducts();

// 과제 2: 반도체 물발자국 시나리오
async function loadScenarios() {
  const panel = document.getElementById("industry-panel");
  const section = document.createElement("section");
  section.className = "card";
  section.style.marginTop = "24px";

  section.innerHTML = `
    <h2>반도체 물발자국 시나리오</h2>
    <p>단위: m³/일</p>
    <p id="scenario-message" role="status">자료를 불러오는 중입니다.</p>
    <div id="scenario-table" style="overflow-x:auto"></div>
    <h3>시나리오별 담수 소비량</h3>
    <p>■ 파랑: 공장 직접 소비　■ 주황: 전력 간접 소비</p>
    <div id="scenario-chart"></div>
  `;
  panel.appendChild(section);

  const message = document.getElementById("scenario-message");

  try {
    const columns = [
      "scenario",
      "direct_m3_day",
      "power_kwh_day",
      "water_l_kwh"
    ];

    // 기존 csv.js의 CSV 읽기 함수를 사용합니다.
    const rows = await readTable("./data/scenarios.csv", columns);

    const results = rows.map((row, index) => {
      if (!row.scenario.trim()) {
        throw new Error(`${index + 1}번째 행의 시나리오 이름이 비어 있습니다.`);
      }

      function readNumber(column) {
        const raw = row[column].trim();

        // 빈칸과 숫자 0을 구분합니다.
        if (raw === "") {
          throw new Error(`${index + 1}번째 행의 ${column}이 비어 있습니다.`);
        }

        const value = Number(raw);
        if (!Number.isFinite(value) || value < 0) {
          throw new Error(`${index + 1}번째 행의 ${column}에는 0 이상의 숫자를 입력하세요.`);
        }

        return value;
      }

      const direct = readNumber("direct_m3_day");
      const power = readNumber("power_kwh_day");
      const coefficient = readNumber("water_l_kwh");
      const indirect = power * coefficient / 1000;
      const total = direct + indirect;

      if (!Number.isFinite(indirect) || !Number.isFinite(total)) {
        throw new Error(`${index + 1}번째 행의 계산값이 너무 큽니다.`);
      }

      return { name: row.scenario, direct, indirect, total };
    });

    // 결과 표 만들기
    const table = document.createElement("table");
    table.style.cssText = "border-collapse:collapse;width:100%;text-align:left";
    table.innerHTML = `
      <thead>
        <tr>
          <th>시나리오</th>
          <th>직접 D</th>
          <th>간접 I</th>
          <th>합계 T</th>
        </tr>
      </thead>
    `;

    const tbody = document.createElement("tbody");

    results.forEach(result => {
      const tr = document.createElement("tr");

      [
        result.name,
        result.direct.toFixed(2),
        result.indirect.toFixed(2),
        result.total.toFixed(2)
      ].forEach(value => {
        const td = document.createElement("td");
        td.textContent = value;
        td.style.cssText = "padding:8px;border-bottom:1px solid #ddd";
        tr.appendChild(td);
      });

      tbody.appendChild(tr);
    });

    table.appendChild(tbody);
    document.getElementById("scenario-table").replaceChildren(table);

    // 누적 막대그래프 만들기
    const chart = document.getElementById("scenario-chart");
    const maxValue = Math.max(...results.map(r => r.total), 1);
    const chartHeight = 200;

    const axisLabel = document.createElement("p");
    axisLabel.textContent =
      `세로축: 담수 소비량 (m³/일)　최댓값 ${maxValue.toFixed(2)}`;
    chart.appendChild(axisLabel);

    const bars = document.createElement("div");
    bars.style.cssText = `
      display:flex;
      align-items:flex-end;
      gap:24px;
      height:${chartHeight + 45}px;
      border-bottom:1px solid #777;
      padding:0 12px;
      overflow-x:auto;
    `;

    results.forEach(result => {
      const column = document.createElement("div");
      column.style.cssText =
        "display:flex;flex-direction:column;align-items:center;min-width:80px";

      const totalLabel = document.createElement("span");
      totalLabel.textContent = result.total.toFixed(2);

      const indirectBar = document.createElement("div");
      indirectBar.style.cssText = `
        width:60px;
        height:${chartHeight * result.indirect / maxValue}px;
        background:#e89938;
      `;
      indirectBar.title = `간접 소비 ${result.indirect.toFixed(2)} m³/일`;

      const directBar = document.createElement("div");
      directBar.style.cssText = `
        width:60px;
        height:${chartHeight * result.direct / maxValue}px;
        background:#3478b9;
      `;
      directBar.title = `직접 소비 ${result.direct.toFixed(2)} m³/일`;

      const name = document.createElement("span");
      name.textContent = result.name;
      name.style.cssText = "margin-top:6px;font-size:12px";

      column.append(totalLabel, indirectBar, directBar, name);
      bars.appendChild(column);
    });

    chart.appendChild(bars);
    message.textContent = "시나리오 자료를 불러왔습니다.";
  } catch (error) {
    message.textContent = "입력 오류: " + error.message;
  }
}

loadScenarios();

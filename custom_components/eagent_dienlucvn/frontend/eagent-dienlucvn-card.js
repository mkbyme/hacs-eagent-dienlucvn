/*
 * eAgent Điện lực Việt Nam — Lovelace card đi kèm integration.
 *
 * Integration tự phục vụ và tự nạp file này vào frontend, không cần thêm resource.
 * Gồm 2 thẻ độc lập:
 *
 *   type: custom:eagent-dienlucvn-card         # hóa đơn (xem từng kỳ)
 *   customer_code: a3146tl11                   # tùy chọn, tự dò nếu chỉ có 1 tài khoản
 *   qr_image_entity: image.qrcode_hoa_don_dien # tùy chọn
 *   show_price_tiers: true                     # bảng bậc giá điện
 *   meter_energy_entity: sensor.dien_theo_thang # tùy chọn — kWh theo tháng từ cảm biến đo riêng
 *   meter_cost_entity: sensor.tien_dien_sau_vat # tùy chọn — để trống thì tự tính theo bậc giá
 *   show_meter: true                           # khối "Tạm tính theo cảm biến"
 *
 *   type: custom:eagent-dienlucvn-chart-card   # biểu đồ dạng tab (cần apexcharts-card)
 *   customer_code: a3146tl11
 *   show_daily: true      # Tiêu thụ 10 ngày
 *   show_index: true      # Chỉ số tổng (công tơ)
 *   show_monthly: true    # Điện & tiền theo tháng
 */

const CARD_VERSION = "2.3.0";
const DOMAIN = "eagent_dienlucvn";
const CARD_TAG = "eagent-dienlucvn-card";
const CHART_CARD_TAG = "eagent-dienlucvn-chart-card";
const STATUS_PAID = "Đã thanh toán";
const WAIT_DEFINED_MS = 5000;
const APEX = { tag: "apexcharts-card", url: "https://github.com/RomRider/apexcharts-card" };
const DOC_URL = "https://github.com/mkbyme/hacs-eagent-dienlucvn";
const PRICE_TABLE_URL = "https://evnhanoi.vn/cskh/gia-ban-dien";

const esc = (value) =>
  String(value ?? "").replace(/[&<>"']/g, (c) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  }[c]));

const num = (value) => {
  const n = parseFloat(value);
  return Number.isNaN(n) ? null : n;
};

const money = (value) => (num(value) ?? 0).toLocaleString("vi-VN", { maximumFractionDigits: 0 });

const kwh = (value) => {
  const n = num(value);
  return n === null ? "-" : n.toLocaleString("vi-VN", { maximumFractionDigits: 2 });
};

const formatTimestamp = (value) => {
  const date = new Date(value);
  if (!value || Number.isNaN(date.getTime())) return "-";
  const pad = (n) => String(n).padStart(2, "0");
  return `${pad(date.getDate())}/${pad(date.getMonth() + 1)}/${date.getFullYear()} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
};

const billTotal = (bill) => (bill.amount_before_tax || 0) + (bill.tax || 0);

/** Tiền điện (đã gồm VAT) theo bậc giá — giống _calc_ecost phía integration. */
function calcCost(used, tiers, vat) {
  let total = 0;
  for (const t of tiers) {
    total += Math.max(0, Math.min(used, t.to ?? Infinity) - t.from) * t.price;
  }
  return Math.round((total * (100 + (num(vat) ?? 0))) / 100);
}

/** "DD/MM/YYYY" → số so sánh được (YYYYMMDD), null nếu sai định dạng. */
function dateKey(value) {
  const m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})$/.exec(String(value ?? "").trim());
  return m ? Number(m[3]) * 10000 + Number(m[2]) * 100 + Number(m[1]) : null;
}

/**
 * Bảng giá có hiệu lực vào ngày `day` (DD/MM/YYYY) từ attribute `price_schedule`
 * (mới nhất trước); không có lịch sử thì dùng `price_tiers` hiện hành.
 */
function tiersOn(attrs, day) {
  const schedule = attrs.price_schedule;
  if (Array.isArray(schedule) && schedule.length) {
    const key = dateKey(day);
    const found = key === null
      ? schedule[0]
      : schedule.find((s) => s.effective_from == null || dateKey(s.effective_from) <= key) || schedule[schedule.length - 1];
    return { tiers: found.tiers, since: found.effective_from };
  }
  return { tiers: attrs.price_tiers, since: attrs.price_effective_from };
}

/** Mã khách hàng (chữ thường) của mọi tài khoản eAgent đang có trong HA. */
function findCustomerCodes(hass) {
  const suffix = "_payment_status";
  const codes = new Set();
  const registry = hass.entities || {};
  for (const entityId of Object.keys(hass.states)) {
    if (!entityId.startsWith("sensor.") || !entityId.endsWith(suffix)) continue;
    const platform = registry[entityId] && registry[entityId].platform;
    if (platform && platform !== DOMAIN) continue;
    const code = entityId.slice("sensor.".length, -suffix.length);
    if (hass.states[`sensor.${code}_econ_total_new`]) codes.add(code);
  }
  return [...codes].sort();
}

function validateCode(config) {
  if (!config) throw new Error("Cấu hình không hợp lệ");
  if (config.customer_code && !/^[a-z0-9_]+$/i.test(config.customer_code)) {
    throw new Error("customer_code chỉ gồm chữ, số và dấu _");
  }
}

function resolveCode(config, hass) {
  if (config.customer_code) return config.customer_code.toLowerCase();
  return hass ? findCustomerCodes(hass)[0] : undefined;
}

function whenDefined(tag) {
  if (customElements.get(tag)) return Promise.resolve(true);
  return Promise.race([
    customElements.whenDefined(tag).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), WAIT_DEFINED_MS)),
  ]);
}

const NOT_FOUND = "Không tìm thấy thiết bị eAgent Điện lực. Hãy cài đặt integration hoặc khai báo customer_code.";

// ---------------------------------------------------------------------------
// Thẻ hóa đơn
// ---------------------------------------------------------------------------

const BILL_SENSORS = [
  "payment_status", "connection_status", "latest_update", "bill_amount",
  "econ_total_old", "econ_total_new", "econ_monthly", "ecost_monthly",
  "econ_daily_new", "ecost_daily_new", "econ_daily_old", "ecost_daily_old",
  "from_date", "to_date",
];

class EAgentDienlucvnCard extends HTMLElement {
  setConfig(config) {
    validateCode(config);
    this._config = { title: "HÓA ĐƠN TIỀN ĐIỆN", show_refresh: true, show_current: true, show_meter: true, show_price_tiers: true, ...config };
    this._code = resolveCode(this._config, this._hass);
    this._index = 0;
    this._tiersOpen = false;
    this._lastStates = null;
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._render();
  }

  set hass(hass) {
    this._hass = hass;
    this._code = resolveCode(this._config, hass);
    const ids = BILL_SENSORS.map((k) => `sensor.${this._code}_${k}`);
    ids.push(this._refreshEntity(), this._config.qr_image_entity,
      this._config.meter_energy_entity, this._config.meter_cost_entity);
    const states = ids.map((id) => id && hass.states[id]);
    if (this._lastStates && states.every((s, i) => s === this._lastStates[i])) return;
    this._lastStates = states;
    this._render();
  }

  getCardSize() {
    return 9;
  }

  _refreshEntity() {
    return `button.${this._code}_refresh`;
  }

  _state(key) {
    const obj = this._hass && this._hass.states[`sensor.${this._code}_${key}`];
    return obj || { state: undefined, attributes: {} };
  }

  /** Hóa đơn mới nhất trước; dùng attribute của sensor nếu chưa có lịch sử. */
  _bills() {
    const bill = this._state("bill_amount").attributes;
    if (bill.history && bill.history.length) return bill.history;
    return bill.period ? [bill] : [];
  }

  _render() {
    if (!this.shadowRoot || !this._config) return;
    if (!this._hass) return;
    if (!this._code || !this._hass.states[`sensor.${this._code}_payment_status`]) {
      this.shadowRoot.innerHTML = `<style>${STYLES}</style><ha-card><div class="warning">${esc(NOT_FOUND)}</div></ha-card>`;
      return;
    }

    const bills = this._bills();
    if (this._index >= bills.length) this._index = Math.max(bills.length - 1, 0);
    const customer = this._state("payment_status").attributes;
    const online = this._state("connection_status").state === "online";
    const hasRefresh = this._config.show_refresh && this._hass.states[this._refreshEntity()];

    this.shadowRoot.innerHTML = `
      <style>${STYLES}</style>
      <ha-card>
        <div class="receipt">
          <div class="head">
            <h3>${esc(this._config.title)}</h3>
            ${hasRefresh ? `<button class="icon refresh" title="Làm mới dữ liệu"><ha-icon icon="mdi:refresh"></ha-icon></button>` : ""}
            <div class="sub">
              ${customer.customer_name ? `<b>${esc(customer.customer_name)}</b><br/>` : ""}
              Mã KH: <b>${esc(this._code.toUpperCase())}</b>
              ${customer.meter ? ` | Điểm đo: ${esc(customer.meter)}` : ""}
            </div>
            <div class="sub small">
              <span class="dot ${online ? "on" : "off"}"></span>${online ? "Trực tuyến" : "Mất kết nối"}
              | <i>Cập nhật: ${esc(formatTimestamp(this._state("latest_update").state))}</i>
            </div>
          </div>
          ${this._config.show_meter ? this._renderMeter() : ""}
          ${this._config.show_current ? this._renderCurrent() : ""}
          ${bills.length ? this._renderBill(bills) : `<p class="empty">Chưa có dữ liệu hóa đơn.</p>`}
          ${this._config.show_price_tiers ? this._renderPriceTiers(bills[this._index]) : ""}
          ${this._renderQr(bills)}
        </div>
      </ha-card>`;

    const tiers = this.shadowRoot.querySelector("details.tiers");
    if (tiers) tiers.addEventListener("toggle", () => { this._tiersOpen = tiers.open; });
    const refresh = this.shadowRoot.querySelector(".refresh");
    if (refresh) refresh.addEventListener("click", () => this._refresh(refresh));
    this.shadowRoot.querySelectorAll("[data-step]").forEach((btn) =>
      btn.addEventListener("click", () => {
        this._index += Number(btn.dataset.step);
        this._render();
      })
    );
  }

  _renderCurrent() {
    const history = this._state("econ_total_new").attributes.history || [];
    const last = history[history.length - 1];
    const prev = history[history.length - 2];
    const day = (label, item, econKey, ecostKey) => `
      <tr class="muted">
        <td>• ${label}${item ? ` <span class="small">(${esc(item.date)})</span>` : ""}</td>
        <td class="num">${kwh(this._state(econKey).state)} kWh</td>
        <td class="num">${money(this._state(ecostKey).state)} đ</td>
      </tr>`;

    return `
      <div class="section">Kỳ hiện tại <span class="small muted">(tạm tính)</span></div>
      <div class="small muted center">${esc(this._state("from_date").state || "-")} → ${esc(this._state("to_date").state || "-")}</div>
      <div class="stats">
        <div><div class="label">Chỉ số đầu kỳ</div><div class="value">${kwh(this._state("econ_total_old").state)}</div></div>
        <div><div class="label">Chỉ số hiện tại</div><div class="value">${kwh(this._state("econ_total_new").state)}</div></div>
        <div><div class="label">Sản lượng</div><div class="value accent">${kwh(this._state("econ_monthly").state)} kWh</div></div>
      </div>
      <table>
        ${day("Hôm qua", last, "econ_daily_new", "ecost_daily_new")}
        ${day("Hôm kia", prev, "econ_daily_old", "ecost_daily_old")}
        <tr class="subtotal">
          <td colspan="2">Tiền điện tạm tính:</td>
          <td class="num">${money(this._state("ecost_monthly").state)} VNĐ</td>
        </tr>
      </table>`;
  }

  /** Tạm tính theo cảm biến đo riêng (vd. công tơ phụ, Shelly…) — chỉ hiện khi khai báo meter_energy_entity. */
  _renderMeter() {
    const energyId = this._config.meter_energy_entity;
    if (!energyId) return "";
    const energy = this._hass.states[energyId];
    const used = energy ? num(energy.state) : null;
    const costId = this._config.meter_cost_entity;
    const costState = costId && this._hass.states[costId];
    let cost = costState ? num(costState.state) : null;
    let source = "theo cảm biến";
    if (!costId && used !== null) {
      const { price_tiers: tiers, vat } = this._state("ecost_monthly").attributes;
      if (tiers && tiers.length) cost = calcCost(used, tiers, vat);
      source = "tự tính theo bậc giá";
    }
    const unit = (energy && energy.attributes.unit_of_measurement) || "kWh";
    const name = (energy && energy.attributes.friendly_name) || energyId;

    return `
      <div class="meter">
        <div class="meter-head"><ha-icon icon="mdi:home-lightning-bolt-outline"></ha-icon>Tạm tính tháng này (cảm biến)</div>
        <div class="meter-row">
          <span>Sản lượng tạm tính:</span>
          <span class="accent">${used === null ? "-" : `${kwh(used)} ${esc(unit)}`}</span>
        </div>
        <div class="meter-row">
          <span>Thành tiền tạm tính <span class="small">(${source}, gồm VAT)</span>:</span>
          <b>${cost === null ? "-" : `${money(cost)} VNĐ`}</b>
        </div>
        <div class="meter-note">
          ${esc(name)} — ${energy ? `cập nhật ${esc(formatTimestamp(energy.last_updated))}` : "không tìm thấy entity"}.<br/>
          Số liệu tham khảo từ cảm biến đo tại nhà — hóa đơn EVN dựa trên chỉ số công tơ của điện lực.
        </div>
      </div>`;
  }

  _renderBill(bills) {
    const current = bills[this._index];
    const previous = bills[this._index + 1];
    const isLatest = this._index === 0;
    const unpaid = isLatest && this._state("payment_status").state !== STATUS_PAID;
    const total = billTotal(current);
    let delta = "";
    if (previous && previous.consumption_kwh) {
      const pct = ((current.consumption_kwh - previous.consumption_kwh) / previous.consumption_kwh) * 100;
      delta = `<span class="${pct > 0 ? "up" : "down"}">${pct > 0 ? "▲" : "▼"} ${Math.abs(pct).toFixed(0)}%</span>`;
    }

    return `
      <div class="period-nav">
        <button class="nav" data-step="1" ${this._index + 1 >= bills.length ? "disabled" : ""} title="Kỳ trước" aria-label="Kỳ trước"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <div class="period">
          <div class="label">Kỳ hóa đơn ${bills.length > 1 ? `(${this._index + 1}/${bills.length})` : ""}</div>
          <div class="value">Tháng ${esc(current.period)}</div>
        </div>
        <button class="nav" data-step="-1" ${isLatest ? "disabled" : ""} title="Kỳ sau" aria-label="Kỳ sau"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
      </div>
      <table>
        <tr>
          <td colspan="2"><b>Từ ngày:</b> ${esc(current.from_date)}</td>
          <td colspan="2" class="num"><b>Đến ngày:</b> ${esc(current.to_date)}</td>
        </tr>
        <tr class="sep">
          <td colspan="2">${isLatest ? `<b>Trạng thái:</b> <span class="${unpaid ? "unpaid" : "paid"}">${esc(this._state("payment_status").state)}</span>` : ""}</td>
          <td colspan="2" class="num small muted"><i>Phát hành: ${esc(current.issue_date || "-")}</i></td>
        </tr>
        <tr class="th">
          <th>Chỉ số</th><th class="num w22">Cũ</th><th class="num w22">Mới</th><th class="num w25">Sản lượng</th>
        </tr>
        <tr class="dashed">
          <td><b>Kỳ ${esc(current.period)}</b></td>
          <td class="num">${esc(current.old_index)}</td>
          <td class="num">${esc(current.new_index)}</td>
          <td class="num accent">${esc(current.consumption_kwh)} kWh</td>
        </tr>
        <tr class="sep muted">
          <td>• Kỳ trước ${previous ? `(${esc(previous.period)})` : ""}</td>
          <td class="num">${esc(previous ? previous.old_index : "-")}</td>
          <td class="num">${esc(previous ? previous.new_index : "-")}</td>
          <td class="num">${previous ? `${esc(previous.consumption_kwh)} kWh` : "-"}</td>
        </tr>
        <tr>
          <td colspan="2" class="muted">Tiền điện chưa thuế:</td>
          <td colspan="2" class="num">${money(current.amount_before_tax)} đ</td>
        </tr>
        <tr>
          <td colspan="2" class="muted">Thuế GTGT:</td>
          <td colspan="2" class="num">${money(current.tax)} đ</td>
        </tr>
        <tr>
          <td colspan="2" class="muted">Kỳ trước:</td>
          <td colspan="2" class="num"><i>${previous ? `${money(billTotal(previous))} VNĐ` : "-"}</i> ${delta}</td>
        </tr>
        <tr class="total ${unpaid ? "" : "done"}">
          <td colspan="2">${unpaid ? "CẦN THANH TOÁN:" : "TỔNG TIỀN:"}</td>
          <td colspan="2" class="num">${money(total)} VNĐ</td>
        </tr>
      </table>`;
  }

  /** Bậc giá điện sinh hoạt, kèm số kWh của kỳ hóa đơn đang xem rơi vào từng bậc. */
  _renderPriceTiers(bill) {
    const attrs = this._state("ecost_monthly").attributes;
    // Kỳ hóa đơn đang xem; chưa có hóa đơn thì dùng kỳ hiện tại (chưa chốt).
    const used = bill ? num(bill.consumption_kwh) ?? 0 : num(this._state("econ_monthly").state) ?? 0;
    const { tiers, since } = bill ? tiersOn(attrs, bill.to_date) : tiersOn(attrs, this._state("to_date").state);
    const { vat } = attrs;
    if (!tiers || !tiers.length) return "";
    const label = bill ? `Tháng ${bill.period}` : "Kỳ này";
    const rows = tiers.map((t, i) => {
      const inTier = Math.max(0, Math.min(used, t.to ?? Infinity) - t.from);
      const range = t.to == null ? `Từ ${t.from + 1} kWh trở lên` : `${t.from === 0 ? 0 : t.from + 1} – ${t.to} kWh`;
      return `
        <tr class="${inTier > 0 ? "active" : "muted"}">
          <td>Bậc ${i + 1}</td>
          <td>${range}</td>
          <td class="num">${money(t.price)}</td>
          <td class="num">${inTier > 0 ? kwh(inTier) : "-"}</td>
        </tr>`;
    }).join("");

    return `
      <details class="tiers"${this._tiersOpen ? " open" : ""}>
        <summary>Bậc giá điện sinh hoạt — ${esc(label)}${bill ? ` (${esc(kwh(used))} kWh)` : ""}</summary>
        <table>
          <tr class="th"><th>Bậc</th><th>Mức sử dụng</th><th class="num">đ/kWh</th><th class="num">${esc(label)}</th></tr>
          ${rows}
        </table>
        <div class="note">
          * Giá chưa gồm thuế GTGT${vat != null ? ` (${esc(vat)}%)` : ""}${since ? `, áp dụng từ ${esc(since)}` : ""}${bill ? "" : "; tiền điện tạm tính dùng bảng giá này"}.
          Nguồn: <a href="${PRICE_TABLE_URL}" target="_blank" rel="noopener noreferrer">EVN Hà Nội — Giá bán điện</a>.
        </div>
      </details>`;
  }

  _renderQr(bills) {
    const qr = this._config.qr_image_entity && this._hass.states[this._config.qr_image_entity];
    const unpaid = this._state("payment_status").state !== STATUS_PAID;
    if (!qr || !unpaid || this._index !== 0 || !qr.attributes.entity_picture) return "";
    return `
      <div class="qr">
        <b>Mã QR thanh toán: ${money(bills[0] ? billTotal(bills[0]) : this._state("bill_amount").state)} VNĐ</b>
        <img src="${esc(qr.attributes.entity_picture)}" alt="QR"/>
      </div>`;
  }

  async _refresh(button) {
    button.disabled = true;
    button.classList.add("spin");
    try {
      await this._hass.callService("button", "press", { entity_id: this._refreshEntity() });
    } finally {
      setTimeout(() => {
        button.disabled = false;
        button.classList.remove("spin");
      }, 2000);
    }
  }

  static getConfigElement() {
    return document.createElement(`${CARD_TAG}-editor`);
  }

  static getStubConfig(hass) {
    const codes = hass ? findCustomerCodes(hass) : [];
    return codes.length ? { customer_code: codes[0] } : {};
  }
}

const STYLES = `
  .receipt { margin: 12px; padding: 10px; border: 1px dashed #777; border-radius: 8px; }
  .head { position: relative; text-align: center; border-bottom: 1px dashed #777; padding-bottom: 8px; margin-bottom: 8px; }
  .head h3 { margin: 0 0 4px; text-transform: uppercase; color: var(--primary-text-color); }
  .sub { font-size: 13px; color: var(--secondary-text-color); }
  .refresh { position: absolute; top: -4px; right: 0; }
  .dot { display: inline-block; width: 8px; height: 8px; border-radius: 50%; margin-right: 4px; }
  .dot.on { background: #4caf50; } .dot.off { background: #f44336; }
  .section { margin: 4px 0 2px; font-weight: bold; color: #009688; text-align: center; text-transform: uppercase; font-size: 13px; }
  .center { text-align: center; }
  .stats { display: grid; grid-template-columns: repeat(3, 1fr); gap: 6px; margin: 8px 0 4px; text-align: center; }
  .meter {
    margin: 8px 0 10px; padding: 10px 12px; border-radius: 8px;
    background-color: rgba(33, 150, 243, 0.1); border: 1px solid rgba(33, 150, 243, 0.25);
  }
  .meter-head { display: flex; align-items: center; gap: 6px; font-weight: bold; margin-bottom: 6px; --mdc-icon-size: 18px; }
  .meter-head ha-icon { color: var(--primary-color); }
  .meter-row { display: flex; justify-content: space-between; gap: 8px; padding: 4px 0; color: var(--secondary-text-color); }
  .meter-row b { color: var(--primary-text-color); white-space: nowrap; }
  .meter-row .accent { white-space: nowrap; }
  .meter-note { margin-top: 4px; font-size: 11px; font-style: italic; color: var(--secondary-text-color); }
  .stats > div { padding: 6px 2px; border-radius: 6px; background-color: rgba(127, 127, 127, 0.08); }
  .label { font-size: 11px; color: var(--secondary-text-color); }
  .stats .value { font-size: 15px; font-weight: bold; color: var(--primary-text-color); }
  table { width: 100%; border-collapse: collapse; font-size: 13px; color: var(--primary-text-color); }
  td, th { padding: 4px; }
  th { text-align: left; }
  .num { text-align: right; }
  .w22 { width: 22%; } .w25 { width: 25%; }
  .muted { color: var(--secondary-text-color); }
  .small { font-size: 11px; }
  .sep { border-bottom: 1px solid var(--divider-color); }
  .sep td { padding-bottom: 8px; }
  .dashed { border-bottom: 1px dashed var(--divider-color); }
  .dashed td { padding-top: 6px; padding-bottom: 6px; }
  .th { font-weight: bold; background-color: rgba(127, 127, 127, 0.06); }
  .accent, .stats .value.accent { color: var(--primary-color); font-weight: bold; }
  .paid { color: #4caf50; font-weight: bold; }
  .unpaid { color: #ff9800; font-weight: bold; }
  .up { color: #f44336; font-size: 11px; } .down { color: #4caf50; font-size: 11px; }
  .subtotal { border-top: 1px dashed var(--divider-color); font-weight: bold; }
  .subtotal .num { color: #ff9800; }
  .total { border-top: 1px solid #f44336; background-color: rgba(244, 67, 54, 0.05); color: #f44336; font-weight: bold; }
  .total.done { border-top-color: #009688; background-color: rgba(0, 150, 136, 0.06); color: #009688; }
  .total td { padding: 8px 4px; font-size: 14px; }
  .total .num { font-size: 15px; }
  .period-nav { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin: 12px 0 6px; padding-top: 8px; border-top: 1px dashed #777; }
  .period { text-align: center; }
  .period .label { font-size: 12px; }
  .period .value { font-size: 16px; font-weight: bold; color: var(--primary-text-color); }
  button.nav {
    display: flex; align-items: center; justify-content: center; flex: none;
    width: 36px; height: 36px; padding: 0; border-radius: 50%; cursor: pointer;
    border: 1px solid var(--divider-color); background-color: rgba(127, 127, 127, 0.1);
    color: var(--primary-color); --mdc-icon-size: 26px;
    -webkit-tap-highlight-color: transparent;
  }
  button.nav:hover:not([disabled]) { background-color: rgba(127, 127, 127, 0.2); }
  button.nav:active:not([disabled]) { transform: scale(0.94); }
  button.nav[disabled] { opacity: 0.3; cursor: default; color: var(--secondary-text-color); }
  .tiers { margin-top: 10px; padding-top: 8px; border-top: 1px dashed #777; font-size: 13px; }
  .tiers summary { cursor: pointer; font-weight: bold; color: #009688; }
  .tiers table { margin-top: 6px; }
  .tiers .active td { font-weight: bold; }
  .tiers .active td:last-child { color: var(--primary-color); }
  .note { margin-top: 6px; font-size: 11px; font-style: italic; line-height: 1.4; color: var(--secondary-text-color); }
  .note a { color: var(--primary-color); }
  .qr { margin-top: 10px; text-align: center; font-size: 13px; }
  .qr img { display: block; margin: 8px auto 0; max-width: 200px; border-radius: 4px; }
  .empty { text-align: center; color: var(--secondary-text-color); }
  .warning { margin: 12px; padding: 8px; font-size: 13px; border-radius: 6px; color: var(--primary-text-color); background-color: rgba(255, 152, 0, 0.15); }
  .warning a { color: var(--primary-color); }
  button.icon { border: none; background: none; padding: 0; cursor: pointer; color: var(--secondary-text-color); vertical-align: middle; --mdc-icon-size: 20px; }
  button.icon:hover:not([disabled]) { color: var(--primary-color); }
  button.icon[disabled] { opacity: 0.3; cursor: default; }
  button.spin ha-icon { animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
`;

// ---------------------------------------------------------------------------
// Thẻ biểu đồ
// ---------------------------------------------------------------------------

// "DD/MM/YYYY" -> timestamp; chạy bên trong data_generator của apexcharts-card
const PARSE_DAY = `
const toTs = (d) => {
  const p = String(d).split('/').map(Number);
  return new Date(p[2], p[1] - 1, p[0]).getTime();
};`;

// Kỳ hóa đơn "M/YYYY" -> ngày 1 của tháng; điểm cuối là kỳ đang tạm tính (tháng kế tiếp).
const monthlyGenerator = (code, billValue, currentKey) => `
const toTs = (p) => {
  const [m, y] = String(p).split('/').map(Number);
  return m && y ? new Date(y, m - 1, 1).getTime() : null;
};
const data = (entity.attributes.history || [])
  .map((b) => [toTs(b.period), ${billValue}])
  .filter((p) => p[0] !== null)
  .sort((a, b) => a[0] - b[0]);
const current = parseFloat((hass.states['sensor.${code}_${currentKey}'] || {}).state);
if (!isNaN(current)) {
  const last = data.length ? new Date(data[data.length - 1][0]) : new Date(new Date().getFullYear(), new Date().getMonth() - 1, 1);
  data.push([new Date(last.getFullYear(), last.getMonth() + 1, 1).getTime(), current]);
}
return data;`;

const CHARTS = [
  {
    key: "daily",
    label: "Tiêu thụ 10 ngày",
    icon: "mdi:lightning-bolt",
    build: (code) => ({
      type: "custom:apexcharts-card",
      graph_span: "11d",
      span: { end: "day" },
      header: { show: true, title: "Điện tiêu thụ 10 ngày", show_states: true, colorize_states: true },
      series: [
        {
          entity: `sensor.${code}_econ_total_new`,
          name: "Tiêu thụ",
          unit: " kWh",
          type: "column",
          color: "var(--primary-color)",
          show: { in_header: "before_now" },
          data_generator: `${PARSE_DAY}
return (entity.attributes.history || []).map((item) => [toTs(item.date), item.consumption]);`,
        },
      ],
      apex_config: { xaxis: { labels: { format: "dd/MM" } }, tooltip: { x: { format: "dd/MM/yyyy" } } },
    }),
  },
  {
    key: "index",
    label: "Chỉ số tổng",
    icon: "mdi:counter",
    build: (code) => ({
      type: "custom:apexcharts-card",
      graph_span: "11d",
      span: { end: "day" },
      header: { show: true, title: "Chỉ số công tơ", show_states: true, colorize_states: true },
      series: [
        {
          entity: `sensor.${code}_econ_total_new`,
          name: "Chỉ số",
          unit: " kWh",
          type: "area",
          color: "#009688",
          stroke_width: 2,
          show: { in_header: "before_now" },
          data_generator: `${PARSE_DAY}
return (entity.attributes.history || []).map((item) => [toTs(item.date), item.index]);`,
        },
      ],
      apex_config: {
        markers: { size: 3 },
        xaxis: { labels: { format: "dd/MM" } },
        tooltip: { x: { format: "dd/MM/yyyy" } },
      },
    }),
  },
  {
    key: "monthly",
    label: "Điện & tiền",
    icon: "mdi:cash",
    build: (code) => ({
      type: "custom:apexcharts-card",
      graph_span: "13month",
      span: { end: "month", offset: "+1month" },
      header: { show: true, title: "Điện & tiền theo tháng (kỳ cuối tạm tính)" },
      yaxis: [
        { id: "kwh", min: 0, decimals: 0 },
        { id: "vnd", min: 0, decimals: 0, opposite: true },
      ],
      series: [
        {
          entity: `sensor.${code}_bill_amount`,
          name: "Điện năng",
          unit: " kWh",
          type: "column",
          yaxis_id: "kwh",
          color: "var(--primary-color)",
          data_generator: monthlyGenerator(code, "b.consumption_kwh || 0", "econ_monthly"),
        },
        {
          entity: `sensor.${code}_bill_amount`,
          name: "Tiền điện",
          unit: " VNĐ",
          type: "line",
          yaxis_id: "vnd",
          color: "#ff9800",
          stroke_width: 3,
          data_generator: monthlyGenerator(code, "(b.amount_before_tax || 0) + (b.tax || 0)", "ecost_monthly"),
        },
      ],
      apex_config: {
        markers: { size: 4 },
        xaxis: { labels: { format: "MM/yyyy" } },
        tooltip: { x: { format: "MM/yyyy" } },
      },
    }),
  },
];

class EAgentDienlucvnChartCard extends HTMLElement {
  setConfig(config) {
    validateCode(config);
    this._config = { show_daily: true, show_index: true, show_monthly: true, ...config };
    this._charts = CHARTS.filter((c) => this._config[`show_${c.key}`] !== false);
    const defaultTab = this._charts.findIndex((c) => c.key === this._config.default_tab);
    this._tab = Math.max(defaultTab, 0);
    if (!this.shadowRoot) this.attachShadow({ mode: "open" });
    this._builtFor = undefined;
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._chart) this._chart.hass = hass;
    this._build();
  }

  getCardSize() {
    return 7;
  }

  async _build() {
    if (!this._config || !this._hass) return;
    const code = resolveCode(this._config, this._hass);
    const key = JSON.stringify([this._config, code, this._tab]);
    if (key === this._builtFor) return;
    this._builtFor = key;

    if (!code) return this._message(esc(NOT_FOUND));
    if (!this._charts.length) return this._message("Hãy bật ít nhất một biểu đồ.");
    if (!(await whenDefined(APEX.tag))) {
      if (key === this._builtFor) {
        this._message(`Thẻ biểu đồ cần cài thêm qua HACS (Frontend): <a href="${APEX.url}" target="_blank" rel="noreferrer">apexcharts-card</a>`);
      }
      return;
    }
    if (key !== this._builtFor) return; // cấu hình đã đổi trong lúc chờ

    const tabs = this._charts.length > 1
      ? `<div class="tabs">${this._charts.map((c, i) => `
          <button class="tab ${i === this._tab ? "active" : ""}" data-tab="${i}">
            <ha-icon icon="${c.icon}"></ha-icon><span>${esc(c.label)}</span>
          </button>`).join("")}</div>`
      : "";
    this.shadowRoot.innerHTML = `<style>${CHART_STYLES}</style><ha-card>${tabs}<div class="chart"></div></ha-card>`;
    this.shadowRoot.querySelectorAll("[data-tab]").forEach((btn) =>
      btn.addEventListener("click", () => {
        this._tab = Number(btn.dataset.tab);
        this._build();
      })
    );

    const chart = document.createElement(APEX.tag);
    chart.setConfig(this._charts[this._tab].build(code));
    chart.hass = this._hass;
    this._chart = chart;
    this.shadowRoot.querySelector(".chart").appendChild(chart);
  }

  _message(html) {
    this._chart = null;
    this.shadowRoot.innerHTML = `<style>${CHART_STYLES}</style><ha-card><div class="warning">${html}</div></ha-card>`;
  }

  static getConfigElement() {
    return document.createElement(`${CHART_CARD_TAG}-editor`);
  }

  static getStubConfig(hass) {
    return EAgentDienlucvnCard.getStubConfig(hass);
  }
}

const CHART_STYLES = `
  ha-card { overflow: hidden; }
  .tabs { display: flex; gap: 4px; padding: 8px 8px 0; border-bottom: 1px solid var(--divider-color); }
  .tab {
    flex: 1; display: flex; align-items: center; justify-content: center; gap: 4px;
    padding: 8px 4px; border: none; background: none; cursor: pointer; font-size: 13px;
    color: var(--secondary-text-color); border-bottom: 2px solid transparent; --mdc-icon-size: 18px;
    -webkit-tap-highlight-color: transparent;
  }
  .tab:hover { color: var(--primary-text-color); }
  .tab.active { color: var(--primary-color); border-bottom-color: var(--primary-color); font-weight: bold; }
  .chart { --ha-card-box-shadow: none; --ha-card-border-width: 0; --ha-card-background: transparent; }
  .warning { margin: 12px; padding: 8px; font-size: 13px; border-radius: 6px; color: var(--primary-text-color); background-color: rgba(255, 152, 0, 0.15); }
  .warning a { color: var(--primary-color); }
`;

// ---------------------------------------------------------------------------
// Trình chỉnh sửa (dùng chung)
// ---------------------------------------------------------------------------

const EDITOR_LABELS = {
  customer_code: "Mã khách hàng",
  title: "Tiêu đề",
  qr_image_entity: "Entity ảnh QR thanh toán (tùy chọn)",
  show_refresh: "Nút làm mới",
  show_current: "Kỳ hiện tại (tạm tính)",
  show_meter: "Tạm tính theo cảm biến",
  meter_energy_entity: "Cảm biến điện theo tháng (kWh, tùy chọn)",
  meter_cost_entity: "Cảm biến tiền điện sau VAT (để trống: tự tính)",
  show_price_tiers: "Bậc giá điện",
  show_daily: "Tiêu thụ 10 ngày",
  show_index: "Chỉ số tổng",
  show_monthly: "Điện & tiền theo tháng",
  default_tab: "Tab mặc định",
};

const codeField = (hass) => {
  const codes = hass ? findCustomerCodes(hass) : [];
  return codes.length
    ? { name: "customer_code", selector: { select: { mode: "dropdown", options: codes } } }
    : { name: "customer_code", selector: { text: {} } };
};

const toggles = (names) => ({
  type: "grid", name: "", schema: names.map((name) => ({ name, selector: { boolean: {} } })),
});

class CardEditor extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  setConfig(config) {
    this._config = config;
    this._render();
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
      this._form.addEventListener("value-changed", (ev) => {
        this.dispatchEvent(new CustomEvent("config-changed", {
          detail: { config: ev.detail.value }, bubbles: true, composed: true,
        }));
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this.constructor.schema(this._hass);
    this._form.data = { ...this.constructor.defaults, ...this._config };
  }
}

class BillCardEditor extends CardEditor {
  static defaults = { show_refresh: true, show_current: true, show_meter: true, show_price_tiers: true };

  static schema(hass) {
    return [
      codeField(hass),
      { name: "title", selector: { text: {} } },
      { name: "qr_image_entity", selector: { entity: { domain: "image" } } },
      { name: "meter_energy_entity", selector: { entity: { domain: "sensor" } } },
      { name: "meter_cost_entity", selector: { entity: { domain: "sensor" } } },
      toggles(["show_meter", "show_current", "show_price_tiers", "show_refresh"]),
    ];
  }
}

class ChartCardEditor extends CardEditor {
  static defaults = { show_daily: true, show_index: true, show_monthly: true };

  static schema(hass) {
    return [
      codeField(hass),
      toggles(["show_daily", "show_index", "show_monthly"]),
      {
        name: "default_tab",
        selector: { select: { mode: "dropdown", options: CHARTS.map((c) => ({ value: c.key, label: c.label })) } },
      },
    ];
  }
}

// ---------------------------------------------------------------------------

const register = (tag, cls, editor, name, description) => {
  if (customElements.get(tag)) return;
  customElements.define(tag, cls);
  customElements.define(`${tag}-editor`, editor);
  window.customCards = window.customCards || [];
  window.customCards.push({ type: tag, name, description, preview: true, documentationURL: DOC_URL });
};

register(CARD_TAG, EAgentDienlucvnCard, BillCardEditor,
  "eAgent Điện lực — Hóa đơn",
  "Hóa đơn tiền điện theo kỳ, sản lượng kỳ hiện tại và trạng thái thanh toán.");
register(CHART_CARD_TAG, EAgentDienlucvnChartCard, ChartCardEditor,
  "eAgent Điện lực — Biểu đồ",
  "Biểu đồ tiêu thụ 10 ngày, chỉ số công tơ, điện & tiền theo tháng (dạng tab). Cần apexcharts-card.");
console.info(`%c EAGENT-DIENLUCVN-CARD %c ${CARD_VERSION} `, "background:#009688;color:#fff", "");

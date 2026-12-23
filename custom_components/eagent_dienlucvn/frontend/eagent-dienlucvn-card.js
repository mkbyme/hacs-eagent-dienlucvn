/*
 * eAgent Điện lực Việt Nam — Lovelace card đi kèm integration.
 *
 * Card này được integration tự đăng ký vào frontend, không cần thêm resource.
 * Nó sinh lại đúng dashboard trong charts/dashboard_evn.yaml:
 *   thẻ hóa đơn (markdown) + nút làm mới + 4 biểu đồ dạng tab.
 *
 *   type: custom:eagent-dienlucvn-card
 *   customer_code: a3146tl11          # tùy chọn, tự dò nếu chỉ có 1 tài khoản
 *   qr_image_entity: image.qrcode_hoa_don_dien   # tùy chọn
 *   show_bill: true
 *   show_refresh: true
 *   show_charts: true
 *
 * Phụ thuộc (HACS → Frontend): apexcharts-card (bắt buộc cho biểu đồ),
 * tabbed-card và bubble-card (tùy chọn — thiếu thì dùng card có sẵn của HA).
 */

const CARD_VERSION = "1.0.0";
const DOMAIN = "eagent_dienlucvn";
const PLACEHOLDER = "CUSTOMER_CODE";
const WAIT_DEFINED_MS = 2000;

const BILL_MARKDOWN = `<div style="padding: 10px; border: 1px dashed #777; border-radius: 8px;">

<div style="text-align: center;">
  <h3 style="margin: 0;">TỔNG CÔNG TY ĐIỆN LỰC</h3>
  <div style="font-size: 13px;">Mã điểm đo: <b>{{ state_attr("sensor.CUSTOMER_CODE_payment_status", "meter") }}</b> ({{ states("sensor.CUSTOMER_CODE_connection_status") }})</div>
</div>
<br/>

<table style="width: 100%; border-collapse: collapse; font-size: 13px;">
  <tr>
    <td colspan="2" style="padding: 4px 0;"><b>Từ ngày:</b> {{ states('sensor.CUSTOMER_CODE_from_date') }}</td>
    <td colspan="2" style="text-align: right; padding: 4px 0;"><b>Đến ngày:</b> {{ states('sensor.CUSTOMER_CODE_to_date') }}</td>
  </tr>
  <tr style="border-bottom: 1px solid #555;">
    <td colspan="2" style="padding: 4px 0 10px 0;"><b>Trạng thái:</b> 
      <span style="color: {% if is_state('sensor.CUSTOMER_CODE_payment_status', 'Đã thanh toán') %} #4CAF50 {% else %} #FF9800 {% endif %}; font-weight: bold;">
        {{ states('sensor.CUSTOMER_CODE_payment_status') }}
      </span>
    </td>
    <td colspan="2" style="text-align: right; padding: 4px 0 10px 0; font-size: 11px;">
      <i>Cập nhật: {{ as_timestamp(states('sensor.CUSTOMER_CODE_latest_update')) | timestamp_custom('%d/%m/%Y %H:%M') }}</i>
    </td>
  </tr>

  <!-- THÔNG TIN CHỈ SỐ LƯỚI ĐIỆN THEO DÕI HÀNG NGÀY -->
  <tr style="font-weight: bold; background-color: rgba(255,255,255,0.1);">
    <th style="text-align: left; padding: 6px;">Hạng mục</th>
    <th style="text-align: right; padding: 6px; width: 20%;">Cũ</th>
    <th style="text-align: right; padding: 6px; width: 20%;">Mới</th>
    <th style="text-align: right; padding: 6px; width: 25%;">Sản lượng</th>
  </tr>

  <tr style="border-bottom: 1px dashed #555;">
    <td style="padding: 8px 6px;"><b>Chỉ số tổng</b></td>
    <td style="text-align: right;">{{ states('sensor.CUSTOMER_CODE_econ_total_old') }}</td>
    <td style="text-align: right;">{{ states('sensor.CUSTOMER_CODE_econ_total_new') }}</td>
    <td style="text-align: right; color: #03A9F4; font-weight: bold;">{{ states('sensor.CUSTOMER_CODE_econ_monthly') }}</td>
  </tr>

  {% set history = state_attr("sensor.CUSTOMER_CODE_econ_total_new", "history") %}
  {% if history is not none and history | length >= 2 %}
    {% set today = history[-1] %}
    {% set today_new = today.index | float(0) %}
    {% set today_old = today_new - (today.consumption | float(0)) %}
    {% set yesterday = history[-2] %}
    {% set yesterday_new = yesterday.index | float(0) %}
    {% set yesterday_old = yesterday_new - (yesterday.consumption | float(0)) %}
  {% else %}
    {% set today_old, today_new, yesterday_old, yesterday_new = '-', '-', '-', '-' %}
  {% endif %}

  <tr style="border-bottom: 1px dashed #555; font-size: 12px;">
    <td style="padding: 6px 6px 6px 15px;">• Hôm kia</td>
    <td style="text-align: right;">{{ yesterday_old | round(2) if yesterday_old != '-' else '-' }}</td>
    <td style="text-align: right;">{{ yesterday_new | round(2) if yesterday_new != '-' else '-' }}</td>
    <td style="text-align: right;">{{ states('sensor.CUSTOMER_CODE_econ_daily_old') }} kWh</td>
  </tr>
  <tr style="border-bottom: 1px solid #555; font-size: 12px;">
    <td style="padding: 6px 6px 6px 15px;">• Hôm qua</td>
    <td style="text-align: right;">{{ today_old | round(2) if today_old != '-' else '-' }}</td>
    <td style="text-align: right;">{{ today_new | round(2) if today_new != '-' else '-' }}</td>
    <td style="text-align: right;">{{ states('sensor.CUSTOMER_CODE_econ_daily_new') }} kWh</td>
  </tr>

  <tr>
    <td colspan="2" style="padding: 10px 6px 4px 6px;">Tiền điện hôm kia:</td>
    <td colspan="2" style="text-align: right; padding: 10px 6px 4px 6px;">{{ "{:,.0f}".format(states('sensor.CUSTOMER_CODE_ecost_daily_old') | float(0)) }} VNĐ</td>
  </tr>
  <tr>
    <td colspan="2" style="padding: 4px 6px;">Tiền điện hôm qua:</td>
    <td colspan="2" style="text-align: right; padding: 4px 6px;">{{ "{:,.0f}".format(states('sensor.CUSTOMER_CODE_ecost_daily_new') | float(0)) }} VNĐ</td>
  </tr>
  <tr style="border-bottom: 2px solid #f44336;">
    <td colspan="2" style="padding: 4px 6px 10px 6px;">Tiền tháng này (tạm tính):</td>
    <td colspan="2" style="text-align: right; padding: 4px 6px 10px 6px; color: #FF9800;">{{ "{:,.0f}".format(states('sensor.CUSTOMER_CODE_ecost_monthly') | float(0)) }} VNĐ</td>
  </tr>

  <!-- THÔNG TIN CHỈ SỐ VÀ CHI TIẾT HÓA ĐƠN ĐỊNH KỲ -->
  {% set bill_sensor = 'sensor.CUSTOMER_CODE_bill_amount' %}
  <tr style="font-weight: bold; background-color: rgba(0,150,136,0.15);">
    <td colspan="4" style="padding: 6px; color: #009688;">Chi tiết Hóa đơn Kỳ {{ state_attr(bill_sensor, 'period') }}</td>
  </tr>
  <tr>
    <td style="padding: 4px 6px;">Chỉ số cũ:</td>
    <td style="text-align: right;"><b>{{ state_attr(bill_sensor, 'old_index') }}</b></td>
    <td style="padding: 4px 6px;">Chỉ số mới:</td>
    <td style="text-align: right;"><b>{{ state_attr(bill_sensor, 'new_index') }}</b></td>
  </tr>
  <tr style="border-bottom: 1px dashed #555;">
    <td colspan="2" style="padding: 4px 6px;">Tổng tiêu thụ:</td>
    <td colspan="2" style="text-align: right; padding: 4px 6px; font-weight: bold; color: #03A9F4;">
      {{ state_attr(bill_sensor, 'consumption_kwh') }} kWh
    </td>
  </tr>

  <!-- CÁC THÔNG TIN THANH TOÁN (TỰ ĐỘNG ẨN KHI ĐÃ THANH TOÁN) -->
  {% if not is_state('sensor.CUSTOMER_CODE_payment_status', 'Đã thanh toán') %}
  <tr>
    <td colspan="2" style="padding: 6px 6px 2px 6px; color: #bbb;">Tiền trước thuế:</td>
    <td colspan="2" style="text-align: right; padding: 6px 6px 2px 6px;">
      {{ "{:,.0f}".format(state_attr(bill_sensor, 'amount_before_tax') | float(0)) }} VNĐ
    </td>
  </tr>
  <tr>
    <td colspan="2" style="padding: 2px 6px 6px 6px; color: #bbb;">Thuế VAT:</td>
    <td colspan="2" style="text-align: right; padding: 2px 6px 6px 6px;">
      {{ "{:,.0f}".format(state_attr(bill_sensor, 'tax') | float(0)) }} VNĐ
    </td>
  </tr>
  <tr style="border-top: 1px solid #f44336;">
    <td colspan="2" style="padding: 10px 6px; font-size: 15px; font-weight: bold; color: #f44336;">
      HÓA ĐƠN THÁNG NÀY (Cần thanh toán):
    </td>
    <td colspan="2" style="text-align: right; padding: 10px 6px; font-size: 16px; font-weight: bold; color: #f44336;">
      {{ "{:,.0f}".format(states(bill_sensor) | float(0)) }} VNĐ
    </td>
  </tr>
  {% endif %}
</table>

<!--QR_BLOCK-->

</div>`;

const QR_BLOCK = `
<!-- KHỐI MÃ QR CODE (ẨN KHI ĐÃ THANH TOÁN) -->
{% if not is_state('sensor.CUSTOMER_CODE_payment_status', 'Đã thanh toán') %}
  <br/>
  <div style="text-align: center;">
    <b>Mã QR Thanh toán: {{ "{:,.0f}".format(states('sensor.CUSTOMER_CODE_bill_amount') | float(0)) }} VNĐ</b>
    <br/><br/>
    <img src="{{ state_attr('__QR_ENTITY__', 'entity_picture') }}" style="max-width: 220px; border-radius: 4px;"/>
  </div>
{% endif %}
`;

// "DD/MM/YYYY" -> timestamp; dùng chung cho mọi data_generator
const PARSE_DATE = `
const toTs = (d) => {
  const p = d.split('/');
  return new Date(p[2] + '-' + p[1] + '-' + p[0]).getTime();
};`;

const MONTHLY_TAIL = (sensorKey) => `
const current = hass.states['sensor.CUSTOMER_CODE_${sensorKey}'];
const currentValue = parseFloat(current ? current.state : NaN);
if (!isNaN(currentValue) && currentValue > 0) {
  chartData.push([new Date().getTime(), currentValue]);
}
return chartData;`;

const CHART_TABS = [
  {
    label: "10 ngày",
    icon: "mdi:lightning-bolt",
    card: {
      type: "custom:apexcharts-card",
      graph_span: "10d",
      header: { show: true, title: "Tiêu thụ điện 10 ngày", show_states: true },
      series: [
        {
          entity: "sensor.CUSTOMER_CODE_econ_total_new",
          name: "Tiêu thụ (kWh)",
          type: "column",
          color: "var(--primary-color)",
          data_generator: `${PARSE_DATE}
return (entity.attributes.history || []).map((item) => [toTs(item.date), item.consumption]);`,
        },
      ],
    },
  },
  {
    label: "Chỉ số",
    icon: "mdi:counter",
    card: {
      type: "custom:apexcharts-card",
      graph_span: "10d",
      header: { show: true, title: "Chỉ số công tơ điện 10 ngày", show_states: true },
      series: [
        {
          entity: "sensor.CUSTOMER_CODE_econ_total_new",
          name: "Chỉ số (Index)",
          type: "area",
          color: "var(--primary-color)",
          data_generator: `${PARSE_DATE}
return (entity.attributes.history || []).map((item) => [toTs(item.date), item.index]);`,
        },
      ],
    },
  },
  {
    label: "Hóa đơn",
    icon: "mdi:cash",
    card: {
      type: "custom:apexcharts-card",
      graph_span: "180d",
      header: { show: true, title: "Hóa đơn theo tháng", show_states: true },
      series: [
        {
          entity: "sensor.CUSTOMER_CODE_bill_amount",
          name: "Tổng tiền (sau VAT)",
          type: "column",
          color: "var(--primary-color)",
          data_generator: `${PARSE_DATE}
const chartData = [...(entity.attributes.history || [])].reverse().map((item) =>
  [toTs(item.from_date), (item.amount_before_tax || 0) + (item.tax || 0)]);
${MONTHLY_TAIL("ecost_monthly")}`,
        },
      ],
      apex_config: { xaxis: { labels: { format: "MM/yyyy" } } },
    },
  },
  {
    label: "Sản lượng",
    icon: "mdi:chart-bar",
    card: {
      type: "custom:apexcharts-card",
      graph_span: "180d",
      header: { show: true, title: "Sản lượng điện tiêu thụ theo tháng", show_states: true },
      series: [
        {
          entity: "sensor.CUSTOMER_CODE_bill_amount",
          name: "Điện năng tiêu thụ",
          unit: " kWh",
          type: "column",
          color: "var(--primary-color)",
          data_generator: `${PARSE_DATE}
const chartData = [...(entity.attributes.history || [])].reverse().map((item) =>
  [toTs(item.from_date), item.consumption_kwh]);
${MONTHLY_TAIL("econ_monthly")}`,
        },
      ],
      apex_config: { xaxis: { labels: { format: "MM/yyyy" } } },
    },
  },
];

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

function withCode(config, code) {
  return JSON.parse(JSON.stringify(config).split(PLACEHOLDER).join(code));
}

function whenDefined(tag) {
  if (customElements.get(tag)) return Promise.resolve(true);
  return Promise.race([
    customElements.whenDefined(tag).then(() => true),
    new Promise((resolve) => setTimeout(() => resolve(false), WAIT_DEFINED_MS)),
  ]);
}

async function buildStackConfig(config, code) {
  const cards = [];

  if (config.show_bill !== false) {
    let content = BILL_MARKDOWN;
    if (config.qr_image_entity) {
      content = content.replace("<!--QR_BLOCK-->", QR_BLOCK.split("__QR_ENTITY__").join(config.qr_image_entity));
    }
    cards.push({ type: "markdown", title: config.title || "🧾 HÓA ĐƠN TIỀN ĐIỆN EVN", content });
  }

  if (config.show_refresh !== false) {
    if (await whenDefined("bubble-card")) {
      cards.push({
        type: "custom:bubble-card",
        card_type: "button",
        button_type: "switch",
        entity: "button.CUSTOMER_CODE_refresh",
        name: "Cập nhật trạng thái",
        force_icon: false,
        state_content: "last_changed",
      });
    } else {
      cards.push({
        type: "tile",
        entity: "button.CUSTOMER_CODE_refresh",
        name: "Cập nhật trạng thái",
        state_content: "last_changed",
        tap_action: {
          action: "perform-action",
          perform_action: "button.press",
          target: { entity_id: "button.CUSTOMER_CODE_refresh" },
        },
      });
    }
  }

  if (config.show_charts !== false) {
    if (await whenDefined("tabbed-card")) {
      cards.push({
        type: "custom:tabbed-card",
        options: { defaultTabIndex: 0 },
        tabs: CHART_TABS.map((t) => ({ attributes: { label: t.label, icon: t.icon }, card: t.card })),
      });
    } else {
      cards.push(...CHART_TABS.map((t) => t.card));
    }
  }

  return withCode({ type: "grid", square: false, columns: 1, cards }, code);
}

class EAgentDienlucvnCard extends HTMLElement {
  setConfig(config) {
    if (!config) throw new Error("Cấu hình không hợp lệ");
    if (config.customer_code && !/^[a-z0-9_]+$/i.test(config.customer_code)) {
      throw new Error("customer_code chỉ gồm chữ, số và dấu _");
    }
    this._config = config;
    this._builtFor = undefined;
    this._build();
  }

  set hass(hass) {
    this._hass = hass;
    if (this._card) this._card.hass = hass;
    this._build();
  }

  getCardSize() {
    return this._card && this._card.getCardSize ? this._card.getCardSize() : 12;
  }

  _resolveCode() {
    if (this._config.customer_code) return this._config.customer_code.toLowerCase();
    if (!this._hass) return undefined;
    const codes = findCustomerCodes(this._hass);
    return codes[0];
  }

  async _build() {
    if (!this._config || !this._hass) return;
    const code = this._resolveCode();
    const key = JSON.stringify([this._config, code]);
    if (key === this._builtFor) return;
    this._builtFor = key;

    if (!code) {
      this._showError(
        "Không tìm thấy thiết bị eAgent Điện lực. Hãy cài đặt integration hoặc khai báo customer_code."
      );
      return;
    }

    const helpers = await window.loadCardHelpers();
    const stackConfig = await buildStackConfig(this._config, code);
    if (key !== this._builtFor) return; // cấu hình đã đổi trong lúc chờ
    const card = await helpers.createCardElement(stackConfig);
    card.hass = this._hass;
    // Card con (custom) chưa được định nghĩa sẽ phát ll-rebuild khi đã sẵn sàng
    card.addEventListener("ll-rebuild", (ev) => {
      ev.stopPropagation();
      this._builtFor = undefined;
      this._build();
    });
    this._replace(card);
  }

  _showError(message) {
    const card = document.createElement("ha-alert");
    card.alertType = "warning";
    card.setAttribute("alert-type", "warning");
    card.textContent = message;
    this._replace(card);
  }

  _replace(card) {
    this._card = card;
    this.replaceChildren(card);
  }

  static getConfigElement() {
    return document.createElement("eagent-dienlucvn-card-editor");
  }

  static getStubConfig(hass) {
    const codes = hass ? findCustomerCodes(hass) : [];
    return codes.length ? { customer_code: codes[0] } : {};
  }
}

const EDITOR_LABELS = {
  customer_code: "Mã khách hàng",
  title: "Tiêu đề thẻ hóa đơn",
  qr_image_entity: "Entity ảnh QR thanh toán (tùy chọn)",
  show_bill: "Hiện thẻ hóa đơn",
  show_refresh: "Hiện nút cập nhật",
  show_charts: "Hiện biểu đồ",
};

class EAgentDienlucvnCardEditor extends HTMLElement {
  set hass(hass) {
    this._hass = hass;
    this._render();
  }

  setConfig(config) {
    this._config = config;
    this._render();
  }

  _schema() {
    const codes = this._hass ? findCustomerCodes(this._hass) : [];
    return [
      codes.length
        ? { name: "customer_code", selector: { select: { mode: "dropdown", options: codes } } }
        : { name: "customer_code", selector: { text: {} } },
      { name: "title", selector: { text: {} } },
      { name: "qr_image_entity", selector: { entity: { domain: "image" } } },
      {
        type: "grid",
        name: "",
        schema: [
          { name: "show_bill", selector: { boolean: {} } },
          { name: "show_refresh", selector: { boolean: {} } },
          { name: "show_charts", selector: { boolean: {} } },
        ],
      },
    ];
  }

  _render() {
    if (!this._hass || !this._config) return;
    if (!this._form) {
      this._form = document.createElement("ha-form");
      this._form.computeLabel = (s) => EDITOR_LABELS[s.name] || s.name;
      this._form.addEventListener("value-changed", (ev) => {
        this.dispatchEvent(
          new CustomEvent("config-changed", {
            detail: { config: ev.detail.value },
            bubbles: true,
            composed: true,
          })
        );
      });
      this.appendChild(this._form);
    }
    this._form.hass = this._hass;
    this._form.schema = this._schema();
    this._form.data = { show_bill: true, show_refresh: true, show_charts: true, ...this._config };
  }
}

if (!customElements.get("eagent-dienlucvn-card")) {
  customElements.define("eagent-dienlucvn-card", EAgentDienlucvnCard);
  customElements.define("eagent-dienlucvn-card-editor", EAgentDienlucvnCardEditor);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: "eagent-dienlucvn-card",
    name: "eAgent Điện lực Việt Nam",
    description: "Hóa đơn tiền điện, nút làm mới và biểu đồ tiêu thụ (dạng tab)",
    preview: false,
    documentationURL: "https://github.com/mkbyme/hacs-eagent-dienlucvn",
  });
  console.info(`%c EAGENT-DIENLUCVN-CARD %c ${CARD_VERSION} `, "background:#009688;color:#fff", "");
}

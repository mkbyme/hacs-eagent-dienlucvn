[![hacs][hacs-badge]][hacs-repo]
[![Project Maintenance][maintenance-badge]][maintenance]

## Công cụ theo dõi điện năng tiêu thụ EVN qua eAgent dành cho HomeAssistant

> **Dựa trên** [nestup_evn](https://github.com/trvqhuy/nestup_evn) của [@trvqhuy](https://github.com/trvqhuy) — cảm ơn tác giả vì đã xây dựng nền tảng open-source cho cộng đồng HA Việt Nam.

Integration này sử dụng API quốc gia **eAgent** (`gateway.dienluc.vn`) thay vì các endpoint riêng lẻ theo vùng, cho phép theo dõi điện năng tiêu thụ trực tiếp trên UI [Home Assistant](https://www.home-assistant.io) mà không cần chọn chi nhánh EVN.

### Điểm khác biệt so với nestup_evn

| | nestup_evn | eagent_dienlucvn |
|---|---|---|
| API | 5 endpoint riêng theo vùng | 1 API quốc gia `gateway.dienluc.vn` |
| Thiết lập | Mã KH → Tài khoản → Ngày bắt đầu HĐ | Tài khoản + Mật khẩu + Mã KH (1 bước) |
| Chọn khu vực | Cần chọn chi nhánh | Tự động phát hiện qua API |
| Chu kì cập nhật | 6 giờ | 1–24 giờ (mặc định 3 giờ, tùy chỉnh được) |
| Lịch sử hóa đơn | Không | Có (toàn bộ, kèm QR code thanh toán) |
| Lịch sử chỉ số | Không | Có (10 ngày gần nhất) |

### Các tính năng

1. Thiết lập **một bước duy nhất** — chỉ cần tài khoản eAgent + mã khách hàng.
2. Hỗ trợ **toàn quốc** qua API eAgent mà không phân biệt vùng miền.
3. Theo dõi **nhiều mã khách hàng** đồng thời.
4. **Chu kỳ cập nhật tùy chỉnh** từ 1 đến 24 giờ, thay đổi được sau khi cài đặt mà không cần xóa integration.
5. Tương thích với tất cả platform HA: **Core**, **Supervisor**, **Hass OS**.
6. **Lịch sử hóa đơn đầy đủ** theo tháng kèm QR code thanh toán ngân hàng.
7. **Lịch sử chỉ số 10 ngày** gần nhất để vẽ biểu đồ tiêu thụ.
8. **Nút làm mới dữ liệu** để lấy dữ liệu mới ngay khi cần (ví dụ sau khi thanh toán hóa đơn).
9. **Giữ nguyên trạng thái cũ khi lỗi** — sensor chỉ được cập nhật khi lấy dữ liệu thành công; sensor `connection_status` cho biết lần cập nhật cuối thành công (`online`) hay thất bại (`offline`).

### Sensors được tạo

Entity ID có dạng `sensor.{ma_khach_hang}_{key}` (tất cả viết thường).

| Sensor | Ý nghĩa | Đơn vị |
|---|---|---|
| `econ_daily_new` | Sản lượng ngày mới nhất | kWh |
| `econ_daily_old` | Sản lượng ngày trước đó | kWh |
| `ecost_daily_new` | Tiền điện ngày mới nhất (tham khảo) | VNĐ |
| `ecost_daily_old` | Tiền điện ngày trước đó (tham khảo) | VNĐ |
| `econ_monthly` | Sản lượng tháng hiện tại | kWh |
| `ecost_monthly` | Tiền điện tháng (tham khảo) | VNĐ |
| `econ_total_new` | Chỉ số công tơ mới nhất ★ | kWh |
| `econ_total_old` | Chỉ số công tơ đầu kỳ | kWh |
| `from_date` | Ngày đầu kỳ hóa đơn | — |
| `to_date` | Ngày tạm chốt (cập nhật mới nhất) | — |
| `payment_status` | Tình trạng thanh toán ★ | — |
| `bill_amount` | Số tiền hóa đơn gần nhất ★ | VNĐ |
| `latest_update` | Thời điểm thử cập nhật lần cuối (cả khi thành công lẫn thất bại) | — |
| `connection_status` | Kết quả lần cập nhật cuối: `online` / `offline` (attributes `last_status`, `last_success`) | — |

> ★ Sensor có **attributes mở rộng** — xem chi tiết bên dưới.
>
> Các sensors tiền điện (`ecost_*`) được tính theo biểu giá bán lẻ sinh hoạt + 8% VAT, chỉ mang tính **tham khảo**.

### Nút làm mới dữ liệu

Ngoài các sensor, integration tạo thêm một entity nút nhấn `button.{ma_khach_hang}_refresh` (tên **"Làm mới dữ liệu"**). Nhấn nút để lấy dữ liệu mới nhất từ eAgent ngay lập tức thay vì chờ chu kỳ cập nhật tiếp theo — hữu ích sau khi thanh toán hóa đơn để `payment_status` và `bill_amount` được cập nhật kịp thời. Có thể dùng nút này trong dashboard hoặc gọi qua automation bằng service `button.press`.

### Attributes mở rộng

Các sensor đánh dấu ★ chứa thêm dữ liệu trong phần **Attributes** (xem tại Developer Tools → States hoặc dùng trong template/automation):

**`payment_status`** — thông tin khách hàng:
- `customer_name`, `address`, `phone`, `meter` (số công tơ), `station`, `new_code`

**`bill_amount`** — chi tiết hóa đơn gần nhất:
- `period`, `issue_date`, `from_date`, `to_date`
- `consumption_kwh`, `amount_before_tax`, `tax`
- `bill_type`, `order_code`, `bank`
- `qr_code` — nội dung QR code VietQR để thanh toán qua ngân hàng
- `history` — danh sách **toàn bộ hóa đơn** các tháng trước (mỗi phần tử có đầy đủ các trường trên kèm `qr_code`)

**`econ_total_new`** — lịch sử chỉ số:
- `meter_no` — số serial công tơ
- `history` — danh sách **10 ngày gần nhất**, mỗi phần tử: `{date, index, consumption}`

## Yêu cầu trước khi cài đặt

### 1. Phiên bản Home Assistant: tối thiểu 2022.7.0

### 2. Tài khoản eAgent

Tải app **eAgent** hoặc đăng ký tại [eagent.vn](https://eagent.vn). Tài khoản bao gồm:
- **Tên đăng nhập**: thường là số điện thoại đăng ký với EVN.
- **Mật khẩu**: mật khẩu tài khoản eAgent.

### 3. Mã khách hàng

Mã khách hàng điện (`customerCode`) có trên hóa đơn điện hàng tháng hoặc trong app eAgent phần thông tin hợp đồng.

### 4. Loại công tơ được hỗ trợ

Chỉ hỗ trợ công tơ **điện tử đo xa ghi theo ngày**. Nếu bạn xem được **sản lượng theo ngày** trên app eAgent thì công tơ của bạn tương thích.

## Cài đặt

### Cách 1: Thêm nhanh qua HACS (khuyến nghị)

Nhấn nút bên dưới để thêm repository này vào HACS ngay lập tức:

[![Open your Home Assistant instance and open a repository inside the Home Assistant Community Store.](https://my.home-assistant.io/badges/hacs_repository.svg)](https://my.home-assistant.io/redirect/hacs_repository/?owner=mkbyme&repository=hacs-eagent-dienlucvn&category=integration)

Sau khi tải xong, **khởi động lại HomeAssistant**, rồi tiến hành [Thiết lập](#thiết-lập) phía dưới.

---

Hoặc thêm thủ công:
> HACS > Integrations > ⋮ > Custom repositories > `https://github.com/mkbyme/hacs-eagent-dienlucvn` > Category: Integration

### Cách 2: Cài đặt thủ công qua Samba / SFTP

1. Tải phiên bản mới nhất từ [GitHub Releases](https://github.com/mkbyme/hacs-eagent-dienlucvn/releases).

2. Sao chép thư mục `custom_components/eagent_dienlucvn` vào thư mục `custom_components` của HomeAssistant.

    ```
    └── configuration.yaml
    └── custom_components
        └── eagent_dienlucvn
            └── __init__.py
            └── sensor.py
            └── button.py
            └── eagent_dienlucvn.py
            └── config_flow.py
            └── const.py
            └── types.py
            └── manifest.json
            └── ...
    ```

3. Khởi động lại HomeAssistant.

## Thiết lập

Sau khi cài đặt, nhấn nút bên dưới để thêm integration trực tiếp vào HomeAssistant của bạn:

[![Open your Home Assistant instance and start setting up a new integration.](https://my.home-assistant.io/badges/config_flow_start.svg)](https://my.home-assistant.io/redirect/config_flow_start/?domain=eagent_dienlucvn)

Hoặc tìm thủ công: **Settings > Devices & Services > Add Integration** → tìm `eAgent Điện lực Việt Nam`.

Điền thông tin trong **một bước duy nhất**:
- **Tài khoản**: số điện thoại đăng ký eAgent
- **Mật khẩu**: mật khẩu eAgent
- **Mã khách hàng**: mã khách hàng điện (ghi trên hóa đơn)
- **Chu kỳ cập nhật dữ liệu**: số giờ giữa các lần lấy dữ liệu từ API (1–24, mặc định 3)

Sau khi xác nhận, các sensors sẽ xuất hiện trong phần Devices.

### Thay đổi chu kỳ cập nhật sau khi cài đặt

Vào **Settings → Devices & Services → eAgent Điện lực Việt Nam → Configure** để chỉnh lại chu kỳ mà không cần xóa và cài lại integration.

## Card dashboard có sẵn

Integration kèm sẵn 2 Lovelace card, **tự nạp vào frontend** khi HA khởi động (không cần thêm resource, không cần chép template). Vào dashboard → **Thêm thẻ** → tìm **eAgent Điện lực**, hoặc dùng YAML.

### Thẻ hóa đơn — `eagent-dienlucvn-card`

Kỳ hiện tại (chỉ số đầu kỳ/hiện tại, tiêu thụ, tiền tạm tính, hôm qua/hôm kia) và hóa đơn từng kỳ — bấm ‹ › để xem lại các kỳ trước (tối đa 12 kỳ), có so sánh với kỳ trước và nút làm mới dữ liệu. Cuối thẻ có bảng **bậc giá điện sinh hoạt** (thu gọn, bấm để mở) cho biết số kWh của kỳ hóa đơn đang xem rơi vào từng bậc (theo bảng giá có hiệu lực ở kỳ đó), nguồn [EVN Hà Nội](https://evnhanoi.vn/cskh/gia-ban-dien).

Nếu có cảm biến đo điện riêng (công tơ phụ, Shelly, PZEM…), khai báo `meter_energy_entity` (sensor kWh **reset theo tháng**) để thẻ hiện thêm khối **Tạm tính theo cảm biến** phía trên khối tạm tính theo API. Tiền điện lấy từ `meter_cost_entity` (đã gồm VAT); để trống thì card tự tính theo bậc giá điện + VAT như integration. Ẩn/hiện bằng `show_meter`.

```yaml
type: custom:eagent-dienlucvn-card
# customer_code: a3146tl11                  # tùy chọn — tự dò nếu chỉ có 1 tài khoản
# qr_image_entity: image.qrcode_hoa_don_dien # tùy chọn — ảnh QR, chỉ hiện khi chưa thanh toán
# title: HÓA ĐƠN TIỀN ĐIỆN
# meter_energy_entity: sensor.dien_theo_thang # tùy chọn — kWh theo tháng từ cảm biến đo riêng
# meter_cost_entity: sensor.tien_dien_sau_vat  # tùy chọn — để trống thì tự tính theo bậc giá
# show_meter: true                          # khối "Tạm tính theo cảm biến"
# show_current: true                        # khối "Kỳ hiện tại (tạm tính)"
# show_price_tiers: true                    # bảng bậc giá điện
# show_refresh: true
```

### Thẻ biểu đồ — `eagent-dienlucvn-chart-card`

3 biểu đồ dạng tab, bật/tắt từng tab được: **Tiêu thụ 10 ngày**, **Chỉ số tổng** (công tơ 10 ngày), **Điện & tiền** theo tháng (cột kWh + đường VNĐ, kỳ cuối là tạm tính).

```yaml
type: custom:eagent-dienlucvn-chart-card
# customer_code: a3146tl11
# show_daily: true
# show_index: true
# show_monthly: true
# default_tab: daily      # daily | index | monthly
```

Thẻ biểu đồ cần [apexcharts-card](https://github.com/RomRider/apexcharts-card) (HACS → Frontend). Tab do card tự vẽ, không cần `tabbed-card`.

> Từ v1.1.0, `eagent-dienlucvn-card` chỉ còn phần hóa đơn — nếu dashboard cũ đang dùng card này để xem biểu đồ, hãy thêm `eagent-dienlucvn-chart-card`.
>
> Sau khi cập nhật integration, nếu card chưa đổi hãy tải lại trang (Ctrl+F5) để xóa cache trình duyệt.

## Dashboard demo (tabbed-card)

File [`charts/dashboard_evn.yaml`](charts/dashboard_evn.yaml) là ví dụ gom 2 card có sẵn vào [tabbed-card](https://github.com/kinghat/tabbed-card): tab **Hóa đơn** (`eagent-dienlucvn-card`) và tab **Biểu đồ** (`eagent-dienlucvn-chart-card`, cần [apexcharts-card](https://github.com/RomRider/apexcharts-card)).

**Cách dùng**: dán nội dung vào Lovelace dạng **Manual card**. `customer_code` để trống thì card tự dò (khi chỉ có 1 tài khoản); có nhiều tài khoản thì bỏ comment và ghi mã khách hàng (viết thường).

### Xem trước

| Hóa đơn theo tháng | Sản lượng theo tháng |
|---|---|
| ![Hóa đơn theo tháng](charts/bill_by_month.png) | ![Sản lượng theo tháng](charts/consumption_by_month.png) |

| Tiêu thụ & chỉ số 10 ngày | Thẻ tóm tắt hóa đơn (dashboard) |
|---|---|
| ![Tiêu thụ 10 ngày](charts/daily_10days.png) | ![Thẻ hóa đơn](charts/dashboard_bill.png) |

## Home Assistant — Ví dụ Automation

Thay `{ma_khach_hang}` bằng mã khách hàng thực tế của bạn (viết thường).

```yaml
alias: Thông báo điện năng tiêu thụ mỗi ngày
mode: single

trigger:
  - platform: time
    at: "08:00:00"

condition:
  - condition: template
    value_template: >-
      {{ states('sensor.{ma_khach_hang}_to_date') == (now() - timedelta(days=1)).strftime('%d/%m/%Y') }}

action:
  - service: notify.notify
    data:
      title: Điện tiêu thụ hôm qua
      message: >
        Ngày {{ states('sensor.{ma_khach_hang}_to_date') }}:
        {{ '\n' }}- Sản lượng: {{ states('sensor.{ma_khach_hang}_econ_daily_new') }} kWh
        {{ '\n' }}- Thành tiền: {{ '{0:_.0f}'.format(states('sensor.{ma_khach_hang}_ecost_daily_new')|int).replace('_','.') }} VNĐ
        {{ '\n' }}- Sản lượng tháng: {{ states('sensor.{ma_khach_hang}_econ_monthly') }} kWh
```

### Thông báo khi có hóa đơn mới cần thanh toán

Khi hóa đơn gần nhất **chưa thanh toán** mà chưa có QR (EVN vừa phát hành, chưa ai mở trên eagent.vn), integration tự gọi API tạo QR VietQR (chỉ một lần cho mỗi hóa đơn), điền vào `qr_code` của `bill_amount`, rồi bắn event `eagent_dienlucvn_bill_qr_created`.

Dữ liệu event: `customer_code`, `merchant_code`, `customer_name`, `address`, `merchant_bill_id`, `month`, `year`, `period`, `amount`, `amount_before_tax`, `tax`, `issue_date`, `from_date`, `to_date`, `old_index`, `new_index`, `consumption_kwh`, `bank`, `order_code`, `qr_code`.

> Event chỉ phát ra khi chính integration tạo QR. Nếu QR đã được tạo trước đó trên web/app eAgent thì không có event.

```yaml
alias: Thông báo hóa đơn điện mới
mode: queued

trigger:
  - platform: event
    event_type: eagent_dienlucvn_bill_qr_created

action:
  - service: notify.notify
    data:
      title: "Hóa đơn điện tháng {{ trigger.event.data.period }}"
      message: >
        {{ trigger.event.data.customer_name }} ({{ trigger.event.data.customer_code }})
        {{ '\n' }}- Tiêu thụ: {{ trigger.event.data.consumption_kwh }} kWh
        {{ '\n' }}- Số tiền: {{ '{0:_.0f}'.format(trigger.event.data.amount).replace('_','.') }} VNĐ
        {{ '\n' }}- Ngân hàng: {{ trigger.event.data.bank }} — mã đơn {{ trigger.event.data.order_code }}
```

### Ví dụ lấy QR code hóa đơn (trong template)

```yaml
# Lấy QR code thanh toán của hóa đơn gần nhất
{{ state_attr('sensor.{ma_khach_hang}_bill_amount', 'qr_code') }}

# Lấy tên khách hàng
{{ state_attr('sensor.{ma_khach_hang}_payment_status', 'customer_name') }}

# Lấy sản lượng ngày đầu tiên trong lịch sử 10 ngày
{{ state_attr('sensor.{ma_khach_hang}_econ_total_new', 'history')[0]['consumption'] }} kWh
```

## Giá bán lẻ điện (sinh hoạt, chưa gồm VAT 8%)

Áp dụng từ **31/10/2026** ([QĐ 2892/QĐ-BCT](https://evnhanoi.vn/assets/FileUpload/TaiLieuGiaBanDien/2_Q%C4%90-BCT_2026_2892.pdf)) — thang 5 bậc:

| Bậc | Mức tiêu thụ (kWh) | Giá (VNĐ/kWh) |
|---|---|---|
| 1 | 0 – 100 | 1.901 |
| 2 | 101 – 200 | 2.289 |
| 3 | 201 – 400 | 2.894 |
| 4 | 401 – 700 | 3.456 |
| 5 | 701+ | 3.844 |

Ngày đọc chỉ số trước 31/10/2026 vẫn tính theo thang 6 bậc cũ (1.984 / 2.050 / 2.380 / 2.998 / 3.350 / 3.460 cho các mốc 0–50 / 51–100 / 101–200 / 201–300 / 301–400 / 401+).

> Xem biểu giá chính thức tại [evn.com.vn](https://www.evn.com.vn/c3/evn-va-khach-hang/Bieu-gia-ban-le-dien-9-79.aspx).

## Lời cảm ơn

Integration này được xây dựng dựa trên nền tảng của **[nestup_evn](https://github.com/trvqhuy/nestup_evn)** — công trình open-source của [@trvqhuy](https://github.com/trvqhuy).

> Không có `nestup_evn`, repo này sẽ không tồn tại như một integration dành cho cộng đồng HA Việt Nam.

[hacs]: https://github.com/custom-components/hacs
[hacs-badge]: https://img.shields.io/badge/HACS-custom-0468BF.svg?style=for-the-badge
[hacs-repo]: https://github.com/mkbyme/hacs-eagent-dienlucvn
[maintenance-badge]: https://img.shields.io/badge/maintainer-%40mkbyme-F2994B?style=for-the-badge
[maintenance]: https://github.com/mkbyme
